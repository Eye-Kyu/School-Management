// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import ComplianceClient from './ComplianceClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/supabase/currentUser', () => ({ getCurrentUserRow: async () => ({ id: 'u1', school_id: 'sch1' }) }));
const update = vi.fn();
let updateResult: { error: { message: string } | null };
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ from: () => ({ update: (v: unknown) => { update(v); return { eq: async () => updateResult }; } }) }),
}));

const request = {
  id: 'd1', status: 'PENDING', reason: 'Moved schools', created_at: '2026-11-01T08:00:00Z',
  requester: { full_name: 'Jane Otieno' }, target: { full_name: 'Amani Otieno', email: 'amani@example.com' },
};

function setup() {
  render(<FeedbackProvider><ComplianceClient deletionRequests={[request]} apiTokens={[]} /></FeedbackProvider>);
}

beforeEach(() => { update.mockReset(); });
afterEach(cleanup);

describe('ComplianceClient deletion review', () => {
  it('asks before approving a permanent deletion, and does nothing on Cancel', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Approve deletion' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Approve deleting Amani Otieno’s data?' });
    expect(dialog).toHaveTextContent('permanently deleted after 30 days');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByText('Waiting for review')).toBeInTheDocument();
  });

  it('keeps the request pending when the update is refused', async () => {
    updateResult = { error: { message: 'permission denied' } };
    setup();
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve deletion' })[0]!);
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Approve deletion' }).at(-1)!); });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: 'APPROVED' }));
    expect(await screen.findByText('Could not save the decision: permission denied')).toBeInTheDocument();
    expect(screen.getByText('Waiting for review')).toBeInTheDocument();
  });

  it('rejects a non-https webhook URL', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/Endpoint URL/), { target: { value: 'http://example.com/hook' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add endpoint' }));
    expect(await screen.findByText(/Use a full https:\/\/ address/, { selector: 'a' })).toBeInTheDocument();
  });
});
