// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import TeacherBehaviourPage from './page';
import { FeedbackProvider } from '@/components/ui/Feedback';

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn().mockResolvedValue({}) }));
vi.mock('@/components/BackButton', () => ({ default: () => null }));

// Chainable stand-in for the Supabase query builder: every call returns the
// builder; awaiting it (or .single()/.maybeSingle()) yields the table's result.
let insertResult: { data: unknown; error: { message: string } | null };
const inserted: unknown[] = [];
const TABLES: Record<string, unknown> = {
  users: { id: 'u1', school_id: 'sch1' },
  teachers: { id: 't1', is_class_teacher_of: 'c1' },
  subject_assignments: [],
  students: [{ id: 's1', user: { full_name: 'Amani Otieno' }, class: { id: 'c1', name: 'Grade 5 Blue' } }],
  behaviour_points: [],
};
function builder(table: string) {
  let isInsert = false;
  const result = () => (isInsert ? insertResult : { data: TABLES[table], error: null });
  const b: Record<string, unknown> = {
    then: (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res),
    single: () => Promise.resolve(result()),
    maybeSingle: () => Promise.resolve(result()),
    insert: (row: unknown) => { isInsert = true; inserted.push(row); return b; },
  };
  for (const m of ['select', 'eq', 'in', 'order', 'limit']) b[m] = () => b;
  return b;
}
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'auth1' } } }) },
    from: (t: string) => builder(t),
  }),
}));

beforeEach(() => {
  inserted.length = 0;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

async function setup() {
  render(<FeedbackProvider><TeacherBehaviourPage /></FeedbackProvider>);
  await screen.findByRole('option', { name: 'Amani Otieno (Grade 5 Blue)' });
}

describe('Teacher behaviour log', () => {
  it('names missing fields instead of submitting', async () => {
    await setup();
    fireEvent.change(screen.getByLabelText(/Points/), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log behaviour' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Student: Choose a student');
    expect(summary).toHaveTextContent('Points: Enter a whole number from 1 to 10');
    expect(summary).toHaveTextContent('Reason');
    expect(inserted).toHaveLength(0);
  });

  it('shows a refused save instead of clearing the form as if it worked', async () => {
    insertResult = { data: null, error: { message: 'new row violates row-level security policy' } };
    await setup();
    fireEvent.change(screen.getByLabelText(/Student/), { target: { value: 's1' } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Helped a classmate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log behaviour' }));

    expect(await screen.findByText(/Could not save: new row violates/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Reason/)).toHaveValue('Helped a classmate');
  });

  it('logs with the local date', async () => {
    insertResult = {
      data: { id: 'bp1', category: 'POSITIVE', points: 2, reason: 'Helped a classmate', date: '2026-11-28', student_id: 's1' },
      error: null,
    };
    await setup();
    fireEvent.change(screen.getByLabelText(/Student/), { target: { value: 's1' } });
    fireEvent.change(screen.getByLabelText(/Points/), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Helped a classmate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log behaviour' }));

    await waitFor(() => expect(inserted).toHaveLength(1));
    const d = new Date();
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(inserted[0]).toMatchObject({ student_id: 's1', points: 2, date: local, category: 'POSITIVE' });
    await waitFor(() => expect(screen.getByLabelText(/Reason/)).toHaveValue(''));
  });
});
