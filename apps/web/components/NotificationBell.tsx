'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Top-bar bell: the number of unread alerts and messages (not to-dos; see
 * feedUnreadTotal). The count comes from the caller (DashboardShell derives it
 * from the shared dashboard-feed query), so the bell, the sidebar badges and
 * the dashboard feed share one request and update together when items are
 * marked read.
 */
export default function NotificationBell({ count }: { count: number }) {
  const pathname = usePathname();

  return (
    <Link
      href="/notifications"
      aria-current={pathname === '/notifications' ? 'page' : undefined}
      className="relative h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-shell text-slate-600 hover:bg-slate-100 transition-colors"
      aria-label={`Notifications${count > 0 ? `, ${count} unread` : ', none unread'}`}
    >
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
        />
      </svg>
      {count > 0 && (
        <span className="absolute top-1 right-1 flex h-4 min-w-[1rem] px-1 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white leading-none tabular">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}
