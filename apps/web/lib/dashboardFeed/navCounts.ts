import type { DashboardFeedResponse } from './types';

/**
 * The bell's number: unread alerts + open conversations + reminders. Mirrors
 * NotificationsAggregationService.getUnreadCount() exactly, so the bell, the
 * avatar menu and the /notifications heading all agree.
 */
export function feedUnreadTotal(feed: DashboardFeedResponse | undefined): number {
  if (!feed) return 0;
  return feed.alerts.filter((a) => !a.isRead).length + feed.conversations.length + feed.reminders.length;
}

/** The nav href a feed item belongs under: the longest nav href that is the
 * item's path or a parent of it. */
function owningHref(itemHref: string, navHrefs: string[]): string | undefined {
  const path = itemHref.split(/[?#]/)[0] ?? itemHref;
  return navHrefs
    .filter((h) => path === h || path.startsWith(h + '/'))
    .sort((a, b) => b.length - a.length)[0];
}

/**
 * Sidebar badge counts, keyed by nav href, derived from the same feed the
 * dashboard shows rather than a second set of queries:
 * - each reminder ("awaiting your action") counts 1 toward the page it links to;
 * - unread messages (summed per conversation) count toward the Messages page.
 * Unread FYI alerts are left to the bell. `excludeHrefs` (e.g. the dashboard
 * itself, which already lists everything) never gets a badge.
 */
export function navBadgeCounts(
  feed: DashboardFeedResponse | undefined,
  navHrefs: string[],
  excludeHrefs: string[] = [],
): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!feed) return counts;
  const eligible = navHrefs.filter((h) => !excludeHrefs.includes(h));
  const add = (href: string | undefined, n: number) => {
    if (!href || n <= 0) return;
    counts[href] = (counts[href] ?? 0) + n;
  };
  for (const r of feed.reminders) add(owningHref(r.href, eligible), 1);
  for (const c of feed.conversations) add(owningHref(c.href, eligible), c.unreadCount || 1);
  return counts;
}
