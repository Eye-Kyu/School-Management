// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import FeesClient from './FeesClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

const BAL = '55555555-5555-4555-8555-555555555555';
const balance = {
  id: BAL, amount_due: 12500, amount_paid: 5000, currency: 'KES', notes: null, as_of_date: '2026-09-01',
  student: { admission_no: 'ADM001', user: { full_name: 'Amani Otieno' } }, term: { name: 'Term 3' },
};

function setup() {
  render(<FeedbackProvider><FeesClient balances={[balance]} /></FeedbackProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Record payment for Amani Otieno' }));
}

beforeEach(() => {
  apiFetch.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('FeesClient record payment', () => {
  it('accepts "5,000" and sends plain digits', async () => {
    apiFetch.mockResolvedValue({});
    setup();
    fireEvent.change(screen.getByLabelText(/Amount \(KES\)/), { target: { value: '5,000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/fees/payments', expect.anything()));
    expect(JSON.parse(apiFetch.mock.calls[0]![1].body)).toMatchObject({ feeBalanceId: BAL, amount: '5000', paymentMethod: 'cash' });
    expect(await screen.findByText('KES 5,000 recorded for Amani Otieno')).toBeInTheDocument();
  });

  it('needs an M-Pesa code for M-Pesa payments, and rejects 0', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/Amount \(KES\)/), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'mpesa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Amount: The amount must be more than 0');
    expect(summary).toHaveTextContent('Reference number: Enter the M-Pesa code');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('asks before recording more than is outstanding', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/Amount \(KES\)/), { target: { value: '75000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(await screen.findByRole('alertdialog', { name: 'Record more than the outstanding KES 7,500?' })).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('says when history failed to load instead of "No payments"', async () => {
    apiFetch.mockRejectedValue(new Error('Network error'));
    render(<FeedbackProvider><FeesClient balances={[balance]} /></FeedbackProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Show payment history for Amani Otieno' }));
    expect(await screen.findByText(/Could not load the payment history \(Network error\)/)).toBeInTheDocument();
    expect(screen.queryByText('No payments recorded yet.')).not.toBeInTheDocument();
  });
});
