// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import AbsenceRequestsClient from './AbsenceRequestsClient';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

const kids = [{ id: '11111111-1111-4111-8111-111111111111', name: 'Amani' }];

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockResolvedValue([]); // GET /absence-requests
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('AbsenceRequestsClient form', () => {
  it('keeps Send enabled and explains what is missing on submit', async () => {
    render(<AbsenceRequestsClient students={kids} />);
    const send = screen.getByRole('button', { name: 'Send request' });
    expect(send).toBeEnabled();

    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'sick' } });
    fireEvent.click(send);

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Please fix the following');
    expect(screen.getByLabelText(/From/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Reason/)).toHaveAccessibleDescription(expect.stringContaining('at least 10 characters'));
    expect(apiFetch).toHaveBeenCalledTimes(1); // only the initial list load, nothing posted
  });

  it('rejects a last day before the first day', async () => {
    render(<AbsenceRequestsClient students={kids} />);
    fireEvent.change(screen.getByLabelText(/From/), { target: { value: '2027-03-10' } });
    fireEvent.change(screen.getByLabelText(/To/), { target: { value: '2027-03-08' } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Family wedding upcountry' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('To: The last day cannot be before the first day')).toBeInTheDocument();
  });

  it('posts a valid request', async () => {
    render(<AbsenceRequestsClient students={kids} />);
    fireEvent.change(screen.getByLabelText(/From/), { target: { value: '2027-03-08' } });
    fireEvent.change(screen.getByLabelText(/To/), { target: { value: '2027-03-09' } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Hospital appointment' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/absence-requests', expect.objectContaining({ method: 'POST' })));
    const body = JSON.parse(apiFetch.mock.calls.find((c) => c[0] === '/absence-requests' && c[1]?.method === 'POST')![1].body);
    expect(body).toEqual({ studentId: kids[0]!.id, startDate: '2027-03-08', endDate: '2027-03-09', reason: 'Hospital appointment' });
  });
});
