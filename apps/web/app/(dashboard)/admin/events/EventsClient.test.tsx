// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll, afterAll } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import EventsClient from './EventsClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args), API_BASE: '/api' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const originalTz = process.env.TZ;
beforeAll(() => { process.env.TZ = 'Africa/Nairobi'; });
afterAll(() => { process.env.TZ = originalTz; });

const meeting = {
  id: 'e1', title: 'PTA meeting', description: null,
  starts_at: '2099-03-05T06:00:00+00:00', ends_at: '2099-03-05T09:00:00+00:00',
  all_day: false, event_type: 'PTA', audience: 'SCHOOL_WIDE', target_grade_level: null, target_class_id: null,
};
const holiday = {
  ...meeting, id: 'e2', title: 'Half term', event_type: 'HOLIDAY', all_day: true,
  starts_at: '2099-03-08T21:00:00+00:00', ends_at: '2099-03-11T20:59:59+00:00',
};

function setup() {
  render(<FeedbackProvider><EventsClient events={[meeting, holiday]} classes={[]} /></FeedbackProvider>);
}

beforeEach(() => {
  apiFetch.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('EventsClient form', () => {
  it('shows a stored time in local time when editing (was 3h early)', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Edit PTA meeting' }));
    expect(screen.getByRole('dialog', { name: 'Edit event' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Start/)).toHaveValue('2099-03-05T09:00');
    expect(screen.getByLabelText(/^End/)).toHaveValue('2099-03-05T12:00');
  });

  it('fills the dates of an all-day event (were blank)', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Half term' }));
    expect(screen.getByLabelText(/First day/)).toHaveValue('2099-03-09');
    expect(screen.getByLabelText(/Last day/)).toHaveValue('2099-03-11');
  });

  it('explains blank and backwards dates instead of crashing', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add event' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Title');
    expect(summary).toHaveTextContent('Enter when the event starts');
    expect(summary).not.toHaveTextContent('Invalid time value');

    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Sports day' } });
    fireEvent.change(screen.getByLabelText(/^Start/), { target: { value: '2099-04-02T10:00' } });
    fireEvent.change(screen.getByLabelText(/^End/), { target: { value: '2099-04-02T08:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
    expect(await screen.findByText('End: The end cannot be before the start')).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('saves an all-day event as the whole local day', async () => {
    apiFetch.mockResolvedValue({ ...holiday, id: 'e3', title: 'Mashujaa Day' });
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add event' }));
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Mashujaa Day' } });
    fireEvent.click(screen.getByLabelText('All-day event'));
    fireEvent.change(screen.getByLabelText(/First day/), { target: { value: '2099-10-20' } });
    fireEvent.change(screen.getByLabelText(/Last day/), { target: { value: '2099-10-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    const body = JSON.parse(apiFetch.mock.calls[0]![1].body);
    expect(body.startsAt).toBe('2099-10-19T21:00:00.000Z');
    expect(body.endsAt).toBe('2099-10-20T20:59:59.000Z');
    expect(body.allDay).toBe(true);
  });

  it('closes on Escape', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add event' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
