// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { PermissionSlipForm, generateSlipCode } from './PermissionSlipForm';

const insert = vi.fn();
let insertResult: { data: unknown; error: { message: string } | null };
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({
      insert: (row: unknown) => {
        insert(row);
        return { select: () => ({ single: async () => insertResult }) };
      },
    }),
  }),
}));
const getCurrentUserRow = vi.fn();
vi.mock('@/lib/supabase/currentUser', () => ({ getCurrentUserRow: (...a: unknown[]) => getCurrentUserRow(...a) }));

const classes = [{ id: 'c1', name: 'Grade 5 Blue' }];

beforeEach(() => {
  insert.mockReset();
  getCurrentUserRow.mockReset().mockResolvedValue({ id: 'u1', school_id: 'sch1' });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('generateSlipCode', () => {
  it('is always 6 characters with no look-alike 0/O/1/I/L', () => {
    for (let i = 0; i < 500; i++) expect(generateSlipCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
});

describe('PermissionSlipForm', () => {
  it('asks for a title, and a class when the audience is one class', async () => {
    render(<PermissionSlipForm classes={classes} onCreated={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Who it is for'), { target: { value: 'CLASS' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create slip' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Title');
    expect(summary).toHaveTextContent('Class: Choose which class');
    expect(insert).not.toHaveBeenCalled();
  });

  it('saves with the signed-in user’s school (admin page used an unfiltered users query)', async () => {
    insertResult = { data: { id: 's1', title: 'Museum trip', description: null, one_time_code: 'ABC234', response_deadline: null, created_at: '' }, error: null };
    const onCreated = vi.fn();
    render(<PermissionSlipForm classes={classes} onCreated={onCreated} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Museum trip' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create slip' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(getCurrentUserRow).toHaveBeenCalledWith('id, school_id');
    expect(insert.mock.calls[0]![0]).toMatchObject({ school_id: 'sch1', created_by_id: 'u1', audience: 'SCHOOL_WIDE', target_class_id: null });
  });

  it('shows a refused save instead of closing as if it worked', async () => {
    insertResult = { data: null, error: { message: 'permission denied' } };
    const onCreated = vi.fn();
    render(<PermissionSlipForm fixedClass={classes[0]} onCreated={onCreated} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Museum trip' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create slip' }));
    expect(await screen.findByText('Could not create the slip: permission denied')).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
    expect(insert.mock.calls[0]![0]).toMatchObject({ audience: 'CLASS', target_class_id: 'c1' });
  });
});
