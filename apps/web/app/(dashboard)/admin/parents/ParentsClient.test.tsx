// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import ParentsClient from './ParentsClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const students = [
  { id: 's1', admission_no: 'ADM001', user: { full_name: 'Amani Otieno' } },
  { id: 's2', admission_no: 'ADM002', user: { full_name: 'Baraka Otieno' } },
  { id: 's3', admission_no: 'ADM003', user: { full_name: 'Chebet Kiprop' } },
];

function setup() {
  render(<FeedbackProvider><ParentsClient initialParents={[]} students={students} /></FeedbackProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Add parent' }));
}

beforeEach(() => {
  apiFetch.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('ParentsClient form', () => {
  it('explains each problem on submit instead of posting', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/Phone/), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create parent account' }));

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Full name');
    expect(summary).toHaveTextContent('Choose at least one child');
    expect(screen.getByLabelText(/Phone/)).toHaveAttribute('aria-invalid', 'true');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('finds children by name or admission number and posts their admission numbers', async () => {
    apiFetch.mockResolvedValue({ userId: 'u1', invite: { kind: 'PHONE_SIGN_IN', link: 'http://x/login', deliveredTo: ['+2547*****78'], delivered: true } });
    setup();
    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Jane Otieno' } });
    fireEvent.change(screen.getByLabelText(/Phone/), { target: { value: '0712 345 678' } });

    const search = screen.getByLabelText(/Children/);
    fireEvent.change(search, { target: { value: 'otieno' } });
    const list = screen.getByRole('list', { name: 'Matching students' });
    expect(within(list).getAllByRole('button')).toHaveLength(2);
    fireEvent.click(within(list).getByRole('button', { name: /Amani/ }));

    // Enter picks a single match without submitting the form.
    fireEvent.change(search, { target: { value: 'adm002' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    const chosen = screen.getByRole('list', { name: 'Chosen children' });
    expect(within(chosen).getAllByRole('listitem')).toHaveLength(2);
    expect(apiFetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Create parent account' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/guardians', expect.objectContaining({ method: 'POST' })));
    const body = JSON.parse(apiFetch.mock.calls[0]![1].body);
    expect(body).toEqual({
      fullName: 'Jane Otieno',
      phone: '+254712345678',
      childAdmissionNos: ['ADM001', 'ADM002'],
      relationship: 'GUARDIAN',
    });
    expect(await screen.findByText(/Jane Otieno was sent an SMS/)).toBeInTheDocument();
  });

  it('lets a chosen child be removed', () => {
    setup();
    fireEvent.change(screen.getByLabelText(/Children/), { target: { value: 'chebet' } });
    fireEvent.click(screen.getByRole('button', { name: /Chebet/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Chebet Kiprop' }));
    expect(screen.queryByRole('list', { name: 'Chosen children' })).not.toBeInTheDocument();
  });
});
