// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ThreadClient from './ThreadClient';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('@/components/UserAvatar', () => ({ default: () => null }));

// Capture the realtime handlers so tests can push INSERT/UPDATE events.
const handlers: Record<string, (p: { new: unknown }) => void> = {};
vi.mock('@/lib/supabase/client', () => {
  const channel = {
    on: (_t: string, opts: { event: string }, cb: (p: { new: unknown }) => void) => { handlers[opts.event] = cb; return channel; },
    subscribe: () => channel,
  };
  const client = { channel: () => channel, removeChannel: () => {} };
  return { createClient: () => client };
});

const mine = { id: 'm1', sender_id: 'me', body: 'Is the trip still on?', is_flagged: false, read_at: null, created_at: new Date().toISOString() };

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ThreadClient conversationId="c1" initialMessages={[mine]} currentUserId="me" otherParty={{ id: 't1', full_name: 'Mr Kamau' }} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  apiFetch.mockReset().mockResolvedValue({});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('ThreadClient', () => {
  it('marks the conversation read when opened', async () => {
    setup();
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/messaging/conversations/c1/read', { method: 'PATCH' }));
  });

  it('shows "Read" when the other person reads my message, without a reload', () => {
    setup();
    expect(screen.getByText(/· Sent/)).toBeInTheDocument();
    act(() => handlers.UPDATE!({ new: { ...mine, read_at: new Date().toISOString() } }));
    expect(screen.getByText('· Read')).toBeInTheDocument();
  });

  it('shows a sent message even with no realtime event, and keeps text on failure', async () => {
    setup();
    const reply = { id: 'm2', sender_id: 'me', body: 'Thanks!', is_flagged: false, read_at: null, created_at: new Date(Date.now() + 1000).toISOString() };
    apiFetch.mockImplementation((path: string, init?: { method?: string }) =>
      path.endsWith('/messages') && !init?.method ? Promise.resolve([mine, reply]) : Promise.resolve({}));
    fireEvent.change(screen.getByLabelText('Reply to Mr Kamau'), { target: { value: 'Thanks!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Thanks!')).toBeInTheDocument();

    apiFetch.mockRejectedValue(new Error('Quiet hours'));
    fireEvent.change(screen.getByLabelText('Reply to Mr Kamau'), { target: { value: 'One more thing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Quiet hours');
    expect(screen.getByLabelText('Reply to Mr Kamau')).toHaveValue('One more thing');
  });
});
