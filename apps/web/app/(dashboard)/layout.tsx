import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createRealClient } from '@/lib/supabase/server';
import { ASSIST_MODE_COOKIE, verifyAssistTokenSync } from '@/lib/assistMode';
import DashboardShell from './DashboardShell';
import AssistModeBanner from './AssistModeBanner';
import PostHogIdentify from '@/components/PostHogIdentify';
import type { SwitcherChild } from '@/components/ChildSwitcher';
import { pickActiveChild } from '@/lib/parent/activeChild';
import { getSavedChildId } from '@/lib/parent/getActiveChildId';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Always the real caller's own session — identity/chrome must reflect the
  // real SuperAdmin, not the target school, even while assist mode swaps
  // page-content reads (see lib/supabase/server.ts's createClient()).
  const supabase = createRealClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: userRow } = await supabase
    .from('users')
    .select('id, full_name, role, avatar_url')
    .eq('auth_id', user.id)
    .maybeSingle();

  const displayName = userRow?.full_name ?? user.email ?? 'User';
  const role = userRow?.role as string | undefined;

  // Parents with several children get a top-bar child switcher.
  let parentChildren: SwitcherChild[] = [];
  if (role === 'PARENT' && userRow?.id) {
    const { data: links } = await supabase
      .from('guardians')
      .select('student:students!inner(id, user:users!inner(full_name))')
      .eq('user_id', userRow.id);
    parentChildren = (links ?? [])
      .map((g: any) => g.student)
      .filter(Boolean)
      .map((s: any) => ({ id: s.id as string, name: (s.user?.full_name as string) ?? 'Child' }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  const activeChildId = pickActiveChild(parentChildren, [getSavedChildId()])?.id ?? null;

  const assistToken = cookies().get(ASSIST_MODE_COOKIE)?.value;
  const assistClaims = role === 'SUPER_ADMIN' ? verifyAssistTokenSync(assistToken) : null;
  let assistSchoolName: string | null = null;
  if (assistClaims) {
    const { data: schoolRow } = await supabase.from('schools').select('name').eq('id', assistClaims.targetSchoolId).maybeSingle();
    assistSchoolName = schoolRow?.name ?? null;
  }

  return (
    <DashboardShell
      role={role ?? ''}
      displayName={displayName}
      avatarUrl={userRow?.avatar_url ?? null}
      parentChildren={parentChildren}
      activeChildId={activeChildId}
    >
      <PostHogIdentify />
      {assistClaims && (
        <AssistModeBanner
          schoolName={assistSchoolName ?? 'this school'}
          superAdminName={displayName}
          schoolId={assistClaims.targetSchoolId}
          accessGrantId={assistClaims.accessGrantId}
        />
      )}
      {children}
    </DashboardShell>
  );
}
