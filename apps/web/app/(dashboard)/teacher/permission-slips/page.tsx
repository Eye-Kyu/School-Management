'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import BackButton from '@/components/BackButton';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';
import { PermissionSlipForm, SlipList, SLIP_FIELDS, type Slip } from '@/components/PermissionSlipForm';

export default function TeacherPermissionSlipsPage() {
  const supabase = createClient();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [classInfo, setClassInfo] = useState<{ id: string; name: string } | null>(null);
  const [slips, setSlips] = useState<Slip[]>([]);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      const { data: userRow } = await supabase.from('users').select('id').eq('auth_id', user.id).maybeSingle();
      const { data: teacherRow } = await supabase
        .from('teachers')
        .select('is_class_teacher_of, class:classes!is_class_teacher_of(id, name)')
        .eq('user_id', userRow?.id ?? '')
        .maybeSingle();
      const cls = teacherRow?.class as unknown as { id: string; name: string } | null;
      if (teacherRow?.is_class_teacher_of && cls) {
        setClassInfo(cls);
        const { data } = await supabase
          .from('permission_slips')
          .select(SLIP_FIELDS)
          .eq('target_class_id', cls.id)
          .order('created_at', { ascending: false });
        setSlips((data ?? []) as Slip[]);
      }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) return <p className="text-sm text-slate-600">Loading…</p>;

  if (!classInfo) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <BackButton href="/teacher" />
          <h1 className="text-2xl font-semibold">Permission slips</h1>
        </div>
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          Only a class teacher can create permission slips, for their own class. Ask your school admin if you need one sent.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <BackButton href="/teacher" />
        <div>
          <h1 className="text-2xl font-semibold">Permission slips: {classInfo.name}</h1>
          <p className="text-sm text-slate-600 mt-0.5">Parents sign slips with a one-time code.</p>
        </div>
      </div>

      <div className="flex justify-end">
        <Button variant={showForm ? 'secondary' : 'primary'} aria-expanded={showForm} onClick={() => setShowForm((v) => !v)}>
          {showForm ? 'Cancel' : 'New slip'}
        </Button>
      </div>

      {showForm && (
        <PermissionSlipForm
          fixedClass={classInfo}
          onCancel={() => setShowForm(false)}
          onCreated={async (slip, { schoolId, userId }) => {
            await supabase.from('audit_logs').insert({
              school_id: schoolId,
              user_id: userId,
              action: 'class_teacher.permission_slip_approve',
              entity_type: 'permission_slip',
              entity_id: slip.id,
              metadata: { classId: classInfo.id, title: slip.title },
            });
            setSlips((p) => [slip, ...p]);
            setShowForm(false);
            toast.success(`Slip created. Signing code ${slip.one_time_code}`);
          }}
        />
      )}

      <SlipList slips={slips} empty="No permission slips yet for this class." />
    </div>
  );
}
