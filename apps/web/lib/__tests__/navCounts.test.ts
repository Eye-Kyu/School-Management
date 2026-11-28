import { describe, it, expect } from 'vitest';
import { feedCounts, feedUnreadTotal, navBadgeCounts } from '../dashboardFeed/navCounts';
import type { DashboardFeedResponse } from '../dashboardFeed/types';

const reminder = (id: string, href: string) => ({ id, title: id, subtitle: '', dueDate: '', href });
const conversation = (id: string, href: string, unreadCount: number) => ({
  id, otherPartyName: 'x', preview: '', timestamp: '', unreadCount, href,
});
const alert = (id: string, isRead: boolean) => ({
  id, kind: 'notification' as const, title: id, body: '', timestamp: '', isRead,
  href: '/notifications', notifType: 'NEW_ANNOUNCEMENT', acknowledgedAt: null,
});

const feed: DashboardFeedResponse = {
  alerts: [alert('a1', false), alert('a2', true)],
  conversations: [conversation('c1', '/admin/messages/c1', 3), conversation('c2', '/admin/messages/c2', 0)],
  reminders: [
    reminder('r1', '/admin/absence-requests'),
    reminder('r2', '/admin/absence-requests'),
    reminder('r3', '/admin/payments'),
    reminder('r4', '/admin'),
    reminder('r5', '/somewhere-not-in-nav'),
  ],
};

const nav = ['/admin', '/admin/absence-requests', '/admin/payments', '/admin/messages'];

describe('navBadgeCounts', () => {
  it('counts reminders per page and unread messages per Messages page', () => {
    expect(navBadgeCounts(feed, nav, ['/admin'])).toEqual({
      '/admin/absence-requests': 2,
      '/admin/payments': 1,
      // 3 unread in c1, plus c2 counted once even with a 0 count (it is in the
      // feed only because it is unread).
      '/admin/messages': 4,
    });
  });

  it('never badges excluded hrefs, and does not push their items up to a parent', () => {
    const counts = navBadgeCounts(feed, nav, ['/admin']);
    expect(counts['/admin']).toBeUndefined();
  });

  it('returns nothing before the feed loads', () => {
    expect(navBadgeCounts(undefined, nav)).toEqual({});
  });
});

describe('feedUnreadTotal', () => {
  it('matches the API formula: unread alerts + unread conversations, not reminders', () => {
    expect(feedUnreadTotal(feed)).toBe(1 + 2);
    expect(feedUnreadTotal(undefined)).toBe(0);
  });

  it('drops as items are read', () => {
    const readAll = { ...feed, alerts: feed.alerts.map((a) => ({ ...a, isRead: true })), conversations: [] };
    expect(feedUnreadTotal(readAll)).toBe(0);
    expect(feedCounts(readAll)).toEqual({ unread: 0, read: feed.alerts.length, reminders: feed.reminders.length });
  });
});
