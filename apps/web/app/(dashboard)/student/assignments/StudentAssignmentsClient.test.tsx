// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import StudentAssignmentsClient from './StudentAssignmentsClient';
import { FeedbackProvider } from '@/components/ui/Feedback';
import { todayLocalIso } from '@/lib/forms/localDateTime';

const upserts: unknown[] = [];
vi.mock('@/lib/supabase/client', () => {
  let client: unknown;
  return {
    createClient: () => (client ??= {
      auth: { getUser: async () => ({ data: { user: { id: 'auth1' } } }) },
      storage: { from: () => ({ upload: async () => ({ error: null }) }) },
      from: (t: string) => t === 'users'
        ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'u1', school_id: 'sch1' } }) }) }) }
        : { upsert: (row: unknown) => { upserts.push(row); return { select: () => ({ single: async () => ({ data: { id: 'sub1', submitted_at: new Date().toISOString(), is_late: false, grade_score: null, grade_comment: null, file_urls: [], content: 'My essay' }, error: null }) }) }; } },
    }),
  };
});
vi.mock('@/components/documents/AttachedDocumentsSection', () => ({ default: () => null }));
vi.mock('@/components/SubmissionFileLink', () => ({ default: () => null }));

const dueToday = { id: 'a1', title: 'Essay', description: null, due_date: todayLocalIso(), max_score: 20, subject: null, term: null };

function setup() {
  render(<FeedbackProvider><StudentAssignmentsClient assignments={[dueToday]} submissionMap={{}} studentId="s1" schoolId="sch1" /></FeedbackProvider>);
}

beforeEach(() => { upserts.length = 0; });
afterEach(cleanup);

describe('StudentAssignmentsClient', () => {
  it('lets a student submit on the due date (was "Deadline passed" from 03:00)', () => {
    setup();
    expect(screen.getByText('Due today')).toBeInTheDocument();
    expect(screen.queryByText('Deadline passed')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Answer' })).toBeInTheDocument();
  });

  it('explains an empty answer, then asks before submitting for good', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit assignment' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Type your answer or attach a file');

    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'My essay' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit assignment' }));
    expect(await screen.findByRole('alertdialog', { name: 'Submit “Essay”?' })).toHaveTextContent("can't change your answer");
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Submit' })); });
    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0]).toMatchObject({ assignment_id: 'a1', student_id: 's1', content: 'My essay' });
  });
});
