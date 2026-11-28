// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import PermissionSlipSigner from './PermissionSlipSigner';
import { todayLocalIso } from '@/lib/forms/localDateTime';

const upserts: unknown[] = [];
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ from: () => ({ upsert: async (row: unknown) => { upserts.push(row); return { error: null }; } }) }),
}));
vi.mock('@/lib/supabase/currentUser', () => ({ getCurrentUserRow: async () => ({ school_id: 'sch1' }) }));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

// Two children; the slip is only for the second child's class.
const students = [
  { id: 'kid-a', name: 'Amani', classId: 'class-4' },
  { id: 'kid-b', name: 'Baraka', classId: 'class-6' },
];
const slip = {
  id: 'slip1', title: 'Museum trip', description: null, audience: 'CLASS', target_class_id: 'class-6',
  response_deadline: todayLocalIso(), one_time_code: 'ABC234',
};

beforeEach(() => { upserts.length = 0; });
afterEach(cleanup);

describe('PermissionSlipSigner', () => {
  it('is still open on its deadline day (expired from 03:00 before)', () => {
    render(<PermissionSlipSigner slips={[slip]} students={students} signedSet={[]} parentUserId="p1" />);
    expect(screen.getByRole('button', { name: 'Sign' })).toBeInTheDocument();
    expect(screen.queryByText(/deadline for this slip has passed/)).not.toBeInTheDocument();
  });

  it('signs for the child the slip is for, not the first child', async () => {
    render(<PermissionSlipSigner slips={[slip]} students={students} signedSet={[]} parentUserId="p1" />);
    fireEvent.change(screen.getByLabelText(/Enter the code/), { target: { value: 'abc234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign' }));
    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0]).toMatchObject({ slip_id: 'slip1', student_id: 'kid-b' });
  });

  it('explains an empty code instead of a disabled button', () => {
    render(<PermissionSlipSigner slips={[slip]} students={students} signedSet={[]} parentUserId="p1" />);
    const sign = screen.getByRole('button', { name: 'Sign' });
    expect(sign).toBeEnabled();
    fireEvent.click(sign);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the code from the school');
  });
});
