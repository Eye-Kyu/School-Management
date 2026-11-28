// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import GradebookClient from './GradebookClient';

vi.mock('@/lib/supabase/currentUser', () => ({ getCurrentUserRow: async () => ({ id: 'u1', school_id: 'sch1' }) }));

const upserts: unknown[] = [];
let upsertError: { message: string } | null = null;
const TABLES: Record<string, unknown[]> = {
  assessments: [{ id: 'a1', name: 'CAT 1', max_marks: 30, assessment_date: null, source_type: 'DIRECT', source_id: null }],
  students: [{ id: 's1', user: { full_name: 'Amani Otieno' } }],
  grades: [],
};
function builder(table: string) {
  const b: Record<string, unknown> = {
    then: (res: (v: unknown) => unknown) => Promise.resolve({ data: TABLES[table], error: null }).then(res),
    upsert: (row: unknown) => { upserts.push(row); return Promise.resolve({ error: upsertError }); },
  };
  for (const m of ['select', 'eq', 'in', 'order']) b[m] = () => b;
  return b;
}
// One shared client, like the real browser client (a singleton): the
// component's load() depends on it, so a new object per render loops.
vi.mock('@/lib/supabase/client', () => {
  let client: { from: (t: string) => unknown } | undefined;
  return { createClient: () => (client ??= { from: (t: string) => builder(t) }) };
});

async function setup() {
  render(
    <GradebookClient
      teacherId="t1"
      myClasses={[{ id: 'c1', name: 'Grade 5 Blue', grade_level: 5 }]}
      subjects={[{ id: 'sub1', name: 'Mathematics' }]}
      terms={[{ id: 'term1', name: 'Term 3', is_current: true }]}
      currentTermId="term1"
    />,
  );
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'sub1' } });
  return screen.findByLabelText('Amani Otieno — CAT 1');
}

beforeEach(() => { upserts.length = 0; upsertError = null; });
afterEach(cleanup);

describe('GradebookClient marks', () => {
  it('saves a mark with the school id and says so', async () => {
    const cell = await setup();
    fireEvent.change(cell, { target: { value: '24' } });
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
    await waitFor(() => expect(upserts).toHaveLength(1), { timeout: 2000 });
    expect(upserts[0]).toMatchObject({ school_id: 'sch1', assessment_id: 'a1', student_id: 's1', score: 24 });
    expect(await screen.findByText('All marks saved')).toBeInTheDocument();
  });

  it('flags a mark above the max instead of saving it', async () => {
    const cell = await setup();
    fireEvent.change(cell, { target: { value: '45' } });
    expect(cell).toHaveAttribute('aria-invalid', 'true');
    expect(cell).toHaveAccessibleDescription('Must be between 0 and 30');
    expect(screen.getByRole('status')).toHaveTextContent('1 mark not saved');
    await new Promise((r) => setTimeout(r, 900));
    expect(upserts).toHaveLength(0);
  });

  it('shows a refused save on the cell (was silent)', async () => {
    upsertError = { message: 'new row violates row-level security policy' };
    const cell = await setup();
    fireEvent.change(cell, { target: { value: '20' } });
    expect(await screen.findByText('1 mark not saved. Fix the cells outlined in red.', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(cell).toHaveAccessibleDescription(/Not saved: new row violates/);
  });
});
