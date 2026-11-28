'use client';

import Link from 'next/link';
import { Badge } from '@school-manager/ui';
import { timeAgo } from '@/lib/utils/timeAgo';
import {
  useDashboardFeed, useMarkFeedItemsRead, useMarkConversationRead, useMarkAllFeedRead,
} from '@/lib/hooks/useDashboardFeed';
import { feedCounts } from '@/lib/dashboardFeed/navCounts';
import type { DashboardFeedResponse, FeedAlertItem, FeedConversationItem } from '@/lib/dashboardFeed/types';
import AcknowledgeButton from './AcknowledgeButton';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';

/**
 * Reads the same TanStack Query cache entry as the bell, the avatar menu and
 * the sidebar badges (seeded from the server render), so marking something
 * read here moves every counter at once. Previously this page kept a private
 * copy of the lists, and marked EVERYTHING read 3 seconds after opening,
 * whether or not it had been looked at. Now an item becomes read when it is
 * opened, when "Mark read" is pressed, or with "Mark all as read".
 */
export default function NotificationsView({ initialFeed }: { initialFeed: DashboardFeedResponse }) {
  const { data } = useDashboardFeed(initialFeed);
  const feed = data ?? initialFeed;
  const { alerts, conversations, reminders } = feed;
  const counts = feedCounts(feed);

  const markItemsRead = useMarkFeedItemsRead();
  const markConversation = useMarkConversationRead();
  const markAllRead = useMarkAllFeedRead();

  // Handles both plain notification ids and `pm:`-prefixed platform-message
  // ids in one call — the backend splits them.
  const markAlertRead = (a: FeedAlertItem) => { if (!a.isRead) markItemsRead.mutate([a.id]); };
  const markConversationRead = (c: FeedConversationItem) => markConversation.mutate(c.id);

  const unreadAlerts = alerts.filter((a) => !a.isRead);
  const readAlerts = alerts.filter((a) => a.isRead);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="text-sm text-slate-700">
          {counts.unread === 0
            ? 'You’re all caught up.'
            : <><strong className="font-semibold text-slate-900">{counts.unread} unread</strong>{counts.read > 0 && ` · ${counts.read} read`}</>}
          {counts.reminders > 0 && ` · ${counts.reminders} to do`}
        </p>
        {counts.unread > 0 && (
          <Button
            variant="secondary"
            size="sm"
            loading={markAllRead.isPending}
            loadingText="Marking…"
            onClick={() => markAllRead.mutate({ alerts, conversations })}
          >
            Mark all as read
          </Button>
        )}
      </div>

      <Section title="Alerts" summary={alerts.length === 0 ? '' : `${unreadAlerts.length} unread`}>
        {alerts.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-600 text-center">No alerts.</p>
        ) : [...unreadAlerts, ...readAlerts].map((a) => (
          <div key={a.id} className={`px-4 py-3 flex items-start justify-between gap-3 ${a.isRead ? '' : 'bg-blue-50/50'}`}>
            <Link href={a.href} onClick={() => markAlertRead(a)} className="min-w-0 flex-1">
              {a.notifType === 'PLATFORM_MESSAGE' && (
                <Badge variant="platformMessage" className="mb-1">From platform team</Badge>
              )}
              <p className={`text-sm flex items-center gap-2 ${a.isRead ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                {!a.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-hidden="true" />}
                <span className="sr-only">{a.isRead ? 'Read:' : 'Unread:'}</span>
                {a.title}
              </p>
              <p className="text-sm text-slate-600 mt-0.5 line-clamp-2">{a.body}</p>
              <p className="text-xs text-slate-500 mt-1">{timeAgo(a.timestamp)}</p>
            </Link>
            <div className="flex items-center gap-2 shrink-0">
              {a.notifType === 'ABSENT_STUDENT' && (
                a.acknowledgedAt
                  ? <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium"><Icon name="check" className="w-3.5 h-3.5" />Acknowledged</span>
                  : <AcknowledgeButton id={a.id} />
              )}
              {!a.isRead && (
                <button
                  onClick={() => markAlertRead(a)}
                  aria-label={`Mark “${a.title}” as read`}
                  className="min-h-9 px-2 rounded-lg text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                >
                  Mark read
                </button>
              )}
            </div>
          </div>
        ))}
      </Section>

      <Section title="Messages" summary={conversations.length === 0 ? '' : `${conversations.length} unread`}>
        {conversations.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-600 text-center">No unread messages.</p>
        ) : conversations.map((c) => (
          <div key={c.id} className="px-4 py-3 flex items-start justify-between gap-3 bg-blue-50/50">
            {/* The thread marks itself read when it opens. */}
            <Link href={c.href} className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-hidden="true" />
                <span className="sr-only">Unread:</span>
                {c.otherPartyName}
              </p>
              <p className="text-sm text-slate-600 mt-0.5 line-clamp-1">{c.preview}</p>
              <p className="text-xs text-slate-500 mt-1">
                {timeAgo(c.timestamp)}{c.unreadCount > 0 && ` · ${c.unreadCount} new message${c.unreadCount === 1 ? '' : 's'}`}
              </p>
            </Link>
            <button
              onClick={() => markConversationRead(c)}
              aria-label={`Mark messages from ${c.otherPartyName} as read`}
              className="min-h-9 px-2 rounded-lg text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 shrink-0"
            >
              Mark read
            </button>
          </div>
        ))}
      </Section>

      <Section title="To do" summary={reminders.length === 0 ? '' : `${reminders.length}`}>
        {reminders.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-600 text-center">Nothing waiting for you.</p>
        ) : reminders.map((r) => (
          <Link key={r.id} href={r.href} className="block px-4 py-3 hover:bg-slate-50">
            <p className="text-sm font-medium text-slate-800">{r.title}</p>
            <p className="text-sm text-slate-600 mt-0.5">{r.subtitle}</p>
            {r.dueDate && <p className="text-xs text-amber-800 mt-1">Due {new Date(r.dueDate).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}</p>}
          </Link>
        ))}
        {reminders.length > 0 && (
          <p className="px-4 py-2 text-xs text-slate-500 border-t border-slate-100">
            These clear when the task is done, so they aren’t counted on the bell.
          </p>
        )}
      </Section>
    </div>
  );
}

function Section({ title, summary, children }: { title: string; summary: string; children: React.ReactNode }) {
  return (
    <details open className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <summary className="px-4 py-3 cursor-pointer text-sm font-semibold text-slate-700 flex items-center justify-between">
        {title}
        {summary && <span className="text-xs font-normal text-slate-600">{summary}</span>}
      </summary>
      <div className="border-t border-slate-100 divide-y divide-slate-100">{children}</div>
    </details>
  );
}
