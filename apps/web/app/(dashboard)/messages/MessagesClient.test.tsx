// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MessagesClient from './MessagesClient';
import { DASHBOARD_FEED_QUERY_KEY } from '@/lib/hooks/useDashboardFeed';
import type { DashboardFeedResponse } from '@/lib/dashboardFeed/types';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock('@/components/UserAvatar', () => ({ default: () => null }));

const teacher = { id: 't1', full_name: 'Mr Kamau' };
const conv = (id: string, parentUnread: number) => ({
  id, last_message_body: 'About homework', last_message_at: '2026-11-27T09:00:00Z',
  parent_unread_count: parentUnread, teacher_unread_count: 0, admin_unread_count: 0, is_flagged: false,
  parent: { id: 'p1', full_name: 'Jane' }, teacher, admin: null, student: null,
});

function setup(feed: DashboardFeedResponse | undefined, convs = [conv('c1', 2)]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  if (feed) client.setQueryData(DASHBOARD_FEED_QUERY_KEY, feed);
  apiFetch.mockImplementation((path: string) => (path === '/dashboard-feed' ? new Promise(() => {}) : Promise.resolve({})));
  render(
    <QueryClientProvider client={client}>
      <MessagesClient role="PARENT" initialConversations={convs} userId="p1" />
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => { apiFetch.mockReset(); push.mockReset(); refresh.mockReset(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(cleanup);

describe('MessagesClient read state', () => {
  it('uses the server count until the shared feed loads', () => {
    setup(undefined);
    expect(screen.getByRole('link', { name: /Mr Kamau\s*, 2 unread messages/ })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 unread');
  });

  it('shows a thread as read once the feed says so (was stale after reading it)', () => {
    setup({ alerts: [], conversations: [], reminders: [] });
    expect(screen.getByRole('link', { name: /Mr Kamau\s*, read/ })).toBeInTheDocument();
    expect(screen.getByRole('status')).not.toHaveTextContent('unread');
  });

  it('reloads the list when the feed has a conversation it does not', () => {
    setup({
      alerts: [], reminders: [],
      conversations: [{ id: 'c-new', otherPartyName: 'Ms Achieng', preview: 'Hi', timestamp: '', unreadCount: 1, href: '/messages/c-new' }],
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('MessagesClient compose', () => {
  it('explains what is missing instead of a disabled Send', async () => {
    setup(undefined, []);
    apiFetch.mockImplementation((path: string) =>
      path === '/messaging/contacts' ? Promise.resolve({ role: 'PARENT', contacts: [{ user_id: 't1', user: teacher }], students: [] }) : new Promise(() => {}));
    fireEvent.click(screen.getByRole('button', { name: 'New message' }));
    expect(await screen.findByRole('dialog', { name: 'New message' })).toBeInTheDocument();
    const send = await screen.findByRole('button', { name: 'Send message' });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Teacher: Choose the teacher to write to');
    expect(summary).toHaveTextContent('Message: Write your message');
  });

  it('closes on Escape', async () => {
    setup(undefined, []);
    apiFetch.mockResolvedValue({ role: 'PARENT', contacts: [], students: [] });
    fireEvent.click(screen.getByRole('button', { name: 'New message' }));
    await screen.findByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
