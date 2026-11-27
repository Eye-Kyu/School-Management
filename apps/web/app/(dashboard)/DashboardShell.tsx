'use client';

import { useState, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import LogoutButton from './LogoutButton';
import AvatarDropdown from '@/components/AvatarDropdown';
import NotificationBell from '@/components/NotificationBell';
import ChildSwitcher, { type SwitcherChild } from '@/components/ChildSwitcher';
import { PER_CHILD_PATHS } from '@/lib/parent/activeChild';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useDashboardFeed, DASHBOARD_FEED_QUERY_KEY } from '@/lib/hooks/useDashboardFeed';
import { feedUnreadTotal, navBadgeCounts } from '@/lib/dashboardFeed/navCounts';
import { useModuleAccess } from '@/lib/hooks/useModuleAccess';

type NavItem = { href: string; label: string; moduleKey?: string };

const NAV: Record<string, NavItem[]> = {
  ADMIN: [
    { href: '/admin',               label: 'Dashboard' },
    { href: '/admin/teachers',      label: 'Teachers' },
    { href: '/admin/departments',   label: 'Departments' },
    { href: '/admin/students',      label: 'Students' },
    { href: '/admin/parents',       label: 'Parents' },
    { href: '/admin/classes',       label: 'Classes' },
    { href: '/admin/subjects',      label: 'Subjects' },
    { href: '/admin/terms',         label: 'Terms' },
    { href: '/admin/timetable',     label: 'Timetable' },
    { href: '/admin/fees',          label: 'Fees' },
    { href: '/admin/attendance',    label: 'Attendance' },
    { href: '/admin/announcements', label: 'Announcements' },
    { href: '/admin/events',        label: 'Events', moduleKey: 'events' },
    { href: '/admin/messages',      label: 'Messages' },
    { href: '/admin/documents',       label: 'Documents', moduleKey: 'document_library' },
    { href: '/admin/report-cards',    label: 'Report Cards', moduleKey: 'assessments' },
    { href: '/admin/promote',         label: 'Promote students' },
    { href: '/admin/analytics',       label: 'Analytics' },
    { href: '/admin/behaviour',       label: 'Behaviour', moduleKey: 'behaviour_tracking' },
    { href: '/admin/prefects',        label: 'Prefects' },
    { href: '/admin/prefect-powers',  label: 'Prefect Powers' },
    { href: '/admin/absence-requests', label: 'Absence Requests' },
    { href: '/leaderboard',           label: 'Leaderboard', moduleKey: 'behaviour_tracking' },
    { href: '/admin/permission-slips',label: 'Permission Slips', moduleKey: 'permission_slips' },
    { href: '/admin/safety-tips',     label: 'Safety Tips', moduleKey: 'safety_tipline' },
    { href: '/admin/substitutes',     label: 'Substitutes', moduleKey: 'substitute_management' },
    { href: '/admin/compliance',      label: 'Compliance & API', moduleKey: 'compliance_api' },
    { href: '/admin/payments',        label: 'Payments', moduleKey: 'payments' },
    { href: '/admin/setup',           label: 'Setup checklist' },
  ],
  TEACHER: [
    { href: '/teacher',             label: 'Dashboard' },
    { href: '/teacher/schedule',    label: 'Schedule' },
    { href: '/teacher/attendance',  label: 'Attendance' },
    { href: '/teacher/assessments', label: 'Assessments', moduleKey: 'assessments' },
    { href: '/teacher/homework',    label: 'Homework', moduleKey: 'homework' },
    { href: '/teacher/assignments',  label: 'Assignments' },
    { href: '/teacher/quizzes',     label: 'Quizzes', moduleKey: 'quizzes' },
    { href: '/teacher/gradebook',   label: 'Gradebook', moduleKey: 'assessments' },
    { href: '/teacher/analytics',   label: 'Analytics' },
    { href: '/teacher/behaviour',   label: 'Behaviour', moduleKey: 'behaviour_tracking' },
    { href: '/teacher/behavior-incidents', label: 'Incident Reports' },
    { href: '/teacher/attendance-remarks', label: 'Attendance Re-marking' },
    { href: '/teacher/absence-requests', label: 'Absence Requests' },
    { href: '/leaderboard',         label: 'Leaderboard', moduleKey: 'behaviour_tracking' },
    { href: '/teacher/permission-slips', label: 'Permission Slips', moduleKey: 'permission_slips' },
    { href: '/documents',           label: 'Documents', moduleKey: 'document_library' },
    { href: '/messages',            label: 'Messages' },
  ],
  STUDENT: [
    { href: '/student',             label: 'Dashboard' },
    { href: '/student/timetable',   label: 'Timetable' },
    { href: '/student/grades',      label: 'Grades' },
    { href: '/student/attendance',  label: 'Attendance' },
    { href: '/student/homework',    label: 'Homework', moduleKey: 'homework' },
    { href: '/student/assignments', label: 'Assignments' },
    { href: '/student/quizzes',     label: 'Quizzes', moduleKey: 'quizzes' },
    { href: '/student/analytics',   label: 'Analytics' },
    { href: '/leaderboard',         label: 'Leaderboard', moduleKey: 'behaviour_tracking' },
    { href: '/documents',           label: 'Documents', moduleKey: 'document_library' },
    { href: '/student/tutor',       label: 'AI Tutor', moduleKey: 'ai_tutor' },
  ],
  PARENT: [
    { href: '/parent',              label: 'Dashboard' },
    { href: '/parent/timetable',    label: 'Timetable' },
    { href: '/parent/grades',       label: 'Grades' },
    { href: '/parent/attendance',   label: 'Attendance' },
    { href: '/parent/absence-requests', label: 'Absence Requests' },
    { href: '/parent/fees',         label: 'Fees' },
    { href: '/parent/homework',           label: 'Homework', moduleKey: 'homework' },
    { href: '/parent/permission-slips',   label: 'Permission Slips', moduleKey: 'permission_slips' },
    { href: '/leaderboard',               label: 'Leaderboard', moduleKey: 'behaviour_tracking' },
    { href: '/documents',           label: 'Documents', moduleKey: 'document_library' },
    { href: '/messages',            label: 'Messages' },
  ],
  SUPER_ADMIN: [
    { href: '/super-admin', label: 'Schools' },
  ],
};

// Admin (~29) and teacher (~17) destinations are grouped so the sidebar scans
// in sections. Grouping is presentation only; every href, label and module
// gate above is unchanged. Anything not listed falls into a trailing "More".
type NavGroup = { title: string; hrefs: string[] };

const ADMIN_GROUPS: NavGroup[] = [
  { title: 'Overview', hrefs: ['/admin', '/admin/analytics', '/admin/setup'] },
  { title: 'People', hrefs: ['/admin/teachers', '/admin/departments', '/admin/students', '/admin/parents', '/admin/prefects', '/admin/prefect-powers', '/admin/substitutes'] },
  { title: 'Teaching', hrefs: ['/admin/classes', '/admin/subjects', '/admin/terms', '/admin/timetable', '/admin/report-cards', '/admin/promote'] },
  { title: 'Day to day', hrefs: ['/admin/attendance', '/admin/absence-requests', '/admin/behaviour', '/leaderboard', '/admin/permission-slips', '/admin/safety-tips'] },
  { title: 'Money', hrefs: ['/admin/fees', '/admin/payments'] },
  { title: 'Messages', hrefs: ['/admin/announcements', '/admin/events', '/admin/messages', '/admin/documents', '/admin/compliance'] },
];

const TEACHER_GROUPS: NavGroup[] = [
  { title: 'Overview', hrefs: ['/teacher', '/teacher/schedule', '/teacher/analytics'] },
  { title: 'Attendance', hrefs: ['/teacher/attendance', '/teacher/attendance-remarks', '/teacher/absence-requests'] },
  { title: 'Classwork & marks', hrefs: ['/teacher/assessments', '/teacher/gradebook', '/teacher/homework', '/teacher/assignments', '/teacher/quizzes'] },
  { title: 'Behaviour', hrefs: ['/teacher/behaviour', '/teacher/behavior-incidents', '/leaderboard'] },
  { title: 'Communication', hrefs: ['/messages', '/teacher/permission-slips', '/documents'] },
];

const ROLE_GROUPS: Record<string, NavGroup[]> = {
  ADMIN: ADMIN_GROUPS,
  TEACHER: TEACHER_GROUPS,
};

/**
 * The nav item for the current page: the longest href that is the path or a
 * parent of it, so /teacher/homework/123 highlights Homework, while the
 * dashboard root (/teacher) only matches itself or pages with no item of
 * their own.
 */
function activeHrefFor(pathname: string, hrefs: string[]): string | undefined {
  return hrefs
    .filter((h) => pathname === h || pathname.startsWith(h + '/'))
    .sort((a, b) => b.length - a.length)[0];
}

function NavLink({
  href, label, active, onClick, badge,
}: NavItem & { active: boolean; onClick?: () => void; badge?: number }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className="nav-link"
    >
      <span className="truncate">{label}</span>
      {badge ? (
        <span className="nav-badge tabular" aria-label={`${badge} waiting`}>
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </Link>
  );
}

// Phone tab bar for the two roles that mostly use phones. Four destinations
// plus "Menu" (the full drawer). An item whose module is off falls back to
// the next candidate, so the bar is always four links.
type TabItem = { href: string; label: string; icon: IconName };
const TAB_BAR: Record<string, TabItem[][]> = {
  PARENT: [
    [{ href: '/parent', label: 'Home', icon: 'home' }],
    [{ href: '/parent/grades', label: 'Grades', icon: 'chart' }],
    [{ href: '/parent/attendance', label: 'Attendance', icon: 'register' }],
    [{ href: '/parent/fees', label: 'Fees', icon: 'wallet' }],
  ],
  STUDENT: [
    [{ href: '/student', label: 'Home', icon: 'home' }],
    [{ href: '/student/timetable', label: 'Timetable', icon: 'calendar' }],
    [
      { href: '/student/homework', label: 'Homework', icon: 'book' },
      { href: '/student/assignments', label: 'Work', icon: 'book' },
    ],
    [{ href: '/student/grades', label: 'Grades', icon: 'chart' }],
  ],
};

const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Admin',
  TEACHER: 'Teacher',
  STUDENT: 'Student',
  PARENT: 'Parent',
  SUPER_ADMIN: 'Platform',
};

export default function DashboardShell({
  role,
  displayName,
  avatarUrl,
  parentChildren = [],
  activeChildId = null,
  children,
}: {
  role: string;
  displayName: string;
  avatarUrl?: string | null;
  parentChildren?: SwitcherChild[];
  activeChildId?: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { isModuleEnabled } = useModuleAccess();

  // Bell + sidebar badges come from the same dashboard-feed query the
  // dashboard renders (one request, one cache entry; mark-read mutations
  // update all three at once). Refreshed on navigation, as the old per-page
  // counts were; the API side caches each user's feed for 60s and drops it
  // when something they act on changes.
  const { data: feed } = useDashboardFeed();
  const queryClient = useQueryClient();
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) { firstPath.current = false; return; }
    queryClient.invalidateQueries({ queryKey: DASHBOARD_FEED_QUERY_KEY, exact: true });
  }, [pathname, queryClient]);

  // Escape closes the mobile drawer.
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSidebarOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  const visible = (NAV[role] ?? []).filter((link) => !link.moduleKey || isModuleEnabled(link.moduleKey));
  // The dashboard (first item) already lists everything, so it never gets a badge.
  const badges = navBadgeCounts(feed, visible.map((l) => l.href), [visible[0]?.href ?? '']);
  const links: (NavItem & { badge?: number })[] = visible.map((link) => ({ ...link, badge: badges[link.href] || undefined }));
  const close = () => setSidebarOpen(false);
  const activeHref = activeHrefFor(pathname, links.map((l) => l.href));
  const showChildSwitcher =
    role === 'PARENT' &&
    parentChildren.length > 1 &&
    PER_CHILD_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));

  // Tab bar: first enabled candidate per slot (module gates come from `links`).
  const tabs = (TAB_BAR[role] ?? [])
    .map((slot) => slot.map((t) => ({ ...t, link: links.find((l) => l.href === t.href) })).find((t) => t.link))
    .filter((t): t is TabItem & { link: NavItem & { badge?: number } } => Boolean(t));
  const hasTabBar = tabs.length > 0;
  // Badges for pages that are in the drawer but not the bar, so "Menu" shows them.
  const tabHrefs = new Set(tabs.map((t) => t.href));
  const menuBadge = links.reduce((n, l) => n + (!tabHrefs.has(l.href) && l.badge ? l.badge : 0), 0);

  const renderLink = (link: NavItem & { badge?: number }) => (
    <NavLink
      key={link.href}
      href={link.href}
      label={link.label}
      badge={link.badge}
      active={link.href === activeHref}
      onClick={close}
    />
  );

  // Admin and teacher: sectioned. Every other role: one short list.
  const groups = ROLE_GROUPS[role];
  const sections =
    groups
      ? groups.map((g) => ({
          title: g.title,
          items: g.hrefs
            .map((h) => links.find((l) => l.href === h))
            .filter((l): l is NavItem & { badge?: number } => Boolean(l)),
        }))
          .concat([{
            title: 'More',
            items: links.filter((l) => !groups.some((g) => g.hrefs.includes(l.href))),
          }])
          .filter((g) => g.items.length > 0)
      : [{ title: '', items: links }];

  return (
    <div data-role={role.toLowerCase() || undefined} className="min-h-screen flex flex-col">
      {/* Lets keyboard users jump past the top bar and the sidebar's links. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-slate-900 focus:shadow-lg focus:outline focus:outline-2 focus:outline-slate-900"
      >
        Skip to content
      </a>

      {/* Top bar */}
      <header className="shell-bar h-14 px-4 flex items-center justify-between sticky top-0 z-30 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {/* Mobile menu */}
          <button
            type="button"
            className={`${hasTabBar ? 'hidden' : 'sm:hidden'} -ml-1 h-10 w-10 inline-flex items-center justify-center rounded-shell text-slate-600 hover:bg-slate-100 transition-colors`}
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            aria-expanded={sidebarOpen}
            aria-controls="dashboard-nav"
          >
            <Icon name="menu" className="w-5 h-5" />
          </button>
          <Link href={NAV[role]?.[0]?.href ?? '/'} className={`shell-wordmark truncate ${showChildSwitcher ? 'hidden sm:inline' : ''}`} aria-label="School Manager, home">
            School Manager
          </Link>
          {role && (
            <span className="shell-role hidden sm:inline-flex">{ROLE_LABEL[role] ?? role.toLowerCase()}</span>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {showChildSwitcher && (
            <ChildSwitcher items={parentChildren} activeId={activeChildId} />
          )}
          <NotificationBell count={feedUnreadTotal(feed)} />
          <span className="text-sm text-slate-600 hidden lg:block truncate max-w-[160px]">{displayName}</span>
          <AvatarDropdown name={displayName} avatarUrl={avatarUrl} role={role} />
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-950/40 sm:hidden"
            onClick={close}
          />
        )}

        {/* Sidebar */}
        <aside
          id="dashboard-nav"
          className={`
            shell-side w-60 flex flex-col shrink-0
            fixed top-14 left-0 z-40 transition-transform duration-200
            ${hasTabBar ? 'bottom-16 sm:bottom-0' : 'bottom-0'}
            sm:sticky sm:top-14 sm:h-[calc(100vh-3.5rem)] sm:translate-x-0
            ${sidebarOpen ? 'translate-x-0 visible' : '-translate-x-full invisible sm:visible'}
          `}
        >
          <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
            {sections.map((section) => (
              <div key={section.title || 'main'} className="space-y-0.5">
                {section.title && <p className="nav-group">{section.title}</p>}
                {section.items.map(renderLink)}
              </div>
            ))}
          </nav>

          <div className="border-t border-slate-200 px-3 py-3 space-y-0.5">
            <NavLink
              href="/profile"
              label="My Profile"
              active={pathname === '/profile'}
              onClick={close}
            />
            <div className="px-3 py-2">
              <LogoutButton />
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main
          id="main"
          tabIndex={-1}
          className={`flex-1 min-w-0 px-4 py-6 sm:px-8 sm:py-8 focus:outline-none ${hasTabBar ? 'pb-24 sm:pb-8' : ''}`}
        >
          <div className="mx-auto w-full max-w-7xl">
            {children}
          </div>
        </main>
      </div>

      {/* Phone tab bar (parents and students). Hidden from sm up, where the sidebar shows. */}
      {hasTabBar && (
        <nav
          aria-label="Quick links"
          className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
        >
          <ul className="grid grid-cols-5 h-16">
            {tabs.map((t) => {
              const active = t.href === activeHref;
              const badge = t.link.badge;
              return (
                <li key={t.href}>
                  <Link
                    href={t.href}
                    onClick={close}
                    aria-current={active ? 'page' : undefined}
                    className={`relative h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none transition-colors ${
                      active ? 'text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    {active && <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[color:var(--color-role)]" aria-hidden="true" />}
                    <Icon name={t.icon} className="w-5 h-5" />
                    <span>{t.label}</span>
                    {badge ? (
                      <span className="absolute top-2 left-1/2 ml-2 min-w-[1rem] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular">
                        {badge > 9 ? '9+' : badge}
                        <span className="sr-only"> waiting</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => setSidebarOpen((o) => !o)}
                aria-expanded={sidebarOpen}
                aria-controls="dashboard-nav"
                className={`relative w-full h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none ${
                  sidebarOpen ? 'text-slate-900' : 'text-slate-600'
                }`}
              >
                <Icon name="menu" className="w-5 h-5" />
                <span>Menu</span>
                {menuBadge > 0 && (
                  <span className="absolute top-2 left-1/2 ml-2 min-w-[1rem] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular">
                    {menuBadge > 9 ? '9+' : menuBadge}
                    <span className="sr-only"> waiting in the menu</span>
                  </span>
                )}
              </button>
            </li>
          </ul>
        </nav>
      )}
    </div>
  );
}
