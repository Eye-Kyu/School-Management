// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NotificationsView from './NotificationsView';
import NotificationBell from '@/components/NotificationBell';
import { useDashboardFeed } from '@/lib/hooks/useDashboardFeed';
import { feedUnreadTotal } from '@/lib/dashboardFeed/navCounts';
import type { DashboardFeedResponse } from '@/lib/dashboardFeed/types';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/notifications' }));

function fixture(): DashboardFeedResponse {
  return {
    alerts: [
      { id: 'n1', kind: 'notification', title: 'School closed Friday', body: 'Public holiday', timestamp: '2026-11-27T10:00:00Z', isRead: false, href: '/parent', notifType: 'NEW_ANNOUNCEMENT', acknowledgedAt: null },
      { id: 'n2', kind: 'notification', title: 'Fee reminder', body: 'Term 3', timestamp: '2026-11-26T10:00:00Z', isRead: false, href: '/parent/fees', notifType: 'FEE_REMINDER', acknowledgedAt: null },
      { id: 'n3', kind: 'notification', title: 'Old alert', body: 'Seen', timestamp: '2026-11-20T10:00:00Z', isRead: true, href: '/parent', notifType: 'NEW_ANNOUNCEMENT', acknowledgedAt: null },
    ],
    conversations: [
      { id: 'c1', otherPartyName: 'Mr Kamau', preview: 'About homework', timestamp: '2026-11-27T09:00:00Z', unreadCount: 2, href: '/messages/c1' },
    ],
    reminders: [
      { id: 'r1', title: 'Sign the museum trip slip', subtitle: 'Grade 5 Blue', dueDate: '2026-12-01', href: '/parent/permission-slips' },
    ],
  };
}

/** The bell, fed from the same cache the way DashboardShell does it. */
function Bell() {
  const { data } = useDashboardFeed();
  return <NotificationBell count={feedUnreadTotal(data)} />;
}

/** A tiny stand-in server: mark-read calls change what the next feed fetch returns. */
function fakeServer(feed: DashboardFeedResponse) {
  const readIds = new Set<string>();
  const readConversations = new Set<string>();
  return (path: string, init?: { body?: string }) => {
    if (path === '/dashboard-feed') {
      return Promise.resolve({
        ...feed,
        alerts: feed.alerts.map((a) => (readIds.has(a.id) ? { ...a, isRead: true } : a)),
        conversations: feed.conversations.filter((c) => !readConversations.has(c.id)),
      });
    }
    if (path === '/dashboard-feed/read') {
      for (const id of JSON.parse(init?.body ?? '{}').ids ?? []) readIds.add(id);
    }
    const m = /^\/messaging\/conversations\/(.+)\/read$/.exec(path);
    if (m) readConversations.add(m[1]!);
    return Promise.resolve({});
  };
}

function setup() {
  const feed = fixture();
  apiFetch.mockImplementation(fakeServer(feed));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Bell />
      <NotificationsView initialFeed={feed} />
    </QueryClientProvider>,
  );
  return feed;
}

beforeEach(() => { apiFetch.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Notifications read / unread', () => {
  it('counts unread alerts and messages, not to-dos', () => {
    setup();
    expect(screen.getByRole('link', { name: 'Notifications, 3 unread' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('3 unread · 1 read · 1 to do');
  });

  it('marks an alert read when it is opened, and the bell drops', async () => {
    setup();
    // Links navigate in the real app; here the click is what matters.
    fireEvent.click(screen.getByRole('link', { name: /Unread: School closed Friday/ }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/dashboard-feed/read', { method: 'PATCH', body: JSON.stringify({ ids: ['n1'] }) }));
    expect(await screen.findByRole('link', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 unread · 2 read');
    expect(screen.getByRole('link', { name: /Read: School closed Friday/ })).toBeInTheDocument();
  });

  it('does not mark anything read just because the page was open (was: all, after 3 s)', async () => {
    vi.useFakeTimers();
    setup();
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(apiFetch).not.toHaveBeenCalledWith('/dashboard-feed/read', expect.anything());
    expect(screen.getByRole('link', { name: 'Notifications, 3 unread' })).toBeInTheDocument();
  });

  it('"Mark all as read" clears the bell', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByRole('link', { name: 'Notifications, none unread' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('You’re all caught up.');
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/messaging/conversations/c1/read', { method: 'PATCH' }));
  });

  it('puts the count back if marking read fails', async () => {
    const feed = setup();
    const server = fakeServer(feed);
    apiFetch.mockImplementation((path: string, init?: { body?: string }) =>
      path === '/dashboard-feed/read' ? Promise.reject(new Error('offline')) : server(path, init));
    fireEvent.click(screen.getByRole('button', { name: 'Mark “Fee reminder” as read' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Notifications, 3 unread' })).toBeInTheDocument());
  });
});
