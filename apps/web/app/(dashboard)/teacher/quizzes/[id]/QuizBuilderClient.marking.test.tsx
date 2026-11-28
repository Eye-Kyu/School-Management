// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import QuizBuilderClient from './QuizBuilderClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

vi.mock('@/lib/hooks/useModuleAccess', () => ({ useModuleAccess: () => ({ isModuleEnabled: () => false }) }));
vi.mock('@/lib/supabase/currentUser', () => ({ getCurrentUserRow: async () => ({ id: 'u1', school_id: 'sch1' }) }));
vi.mock('./AiQuizGenerator', () => ({ default: () => null }));

const updates: unknown[] = [];
const inserts: unknown[] = [];
let insertResult: { data: unknown; error: { message: string } | null } = { data: null, error: null };
vi.mock('@/lib/supabase/client', () => {
  let client: unknown;
  return {
    createClient: () => (client ??= {
      rpc: (name: string) => Promise.resolve(name === 'quiz_answer_keys'
        ? { data: [{ question_id: 'q1', correct_option_id: 'b' }], error: null }
        : { data: null, error: null }),
      from: () => ({
        update: (v: unknown) => { updates.push(v); return { eq: async () => ({ error: null }) }; },
        insert: (v: unknown) => { inserts.push(v); return { select: () => ({ single: async () => insertResult }) }; },
      }),
    }),
  };
});

const questions = [
  { id: 'q1', position: 0, kind: 'MCQ' as const, body: '2 + 2?', options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }], correct_option_id: null, points: 2 },
  { id: 'q2', position: 1, kind: 'SHORT_ANSWER' as const, body: 'Explain photosynthesis', options: null, correct_option_id: null, points: 5 },
];
// Score already includes an earlier short-answer mark of 3 (2 MCQ + 3).
const attempt = {
  id: 'at1', student_id: 's1', submitted_at: '2026-11-27T10:00:00Z', score: 5, max_score: 7, tab_blur_count: 0,
  answers: { q1: 'b', q2: 'Plants make food from light' },
  student: { user: { full_name: 'Amani Otieno' } },
};

function setup() {
  render(<FeedbackProvider><QuizBuilderClient quiz={{ id: 'quiz1', is_published: true }} initialQuestions={questions} attempts={[attempt]} /></FeedbackProvider>);
}

beforeEach(() => { updates.length = 0; inserts.length = 0; Element.prototype.scrollIntoView = vi.fn(); });
afterEach(cleanup);

describe('QuizBuilderClient marking', () => {
  it('shows the student’s short answer (answers were never loaded)', () => {
    setup();
    expect(screen.getByText('Plants make food from light')).toBeInTheDocument();
  });

  it('shows the correct option from the answer key after a reload', async () => {
    setup();
    expect(await screen.findByLabelText('Correct answer')).toBeInTheDocument();
  });

  it('recomputes the score instead of adding short-answer marks again', async () => {
    setup();
    await screen.findByLabelText('Correct answer'); // key loaded
    fireEvent.change(screen.getByLabelText('Mark'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save final score' }));
    // 2 (MCQ, from the key) + 4 = 6, not the old 5 + 4 = 9.
    await waitFor(() => expect(updates).toEqual([{ score: 6 }]));
    fireEvent.click(screen.getByRole('button', { name: 'Save final score' }));
    await waitFor(() => expect(updates).toEqual([{ score: 6 }, { score: 6 }]));
  });

  it('rejects a mark above the question’s points', async () => {
    setup();
    await screen.findByLabelText('Correct answer');
    fireEvent.change(screen.getByLabelText('Mark'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save final score' }));
    expect(await screen.findByText('Between 0 and 5')).toBeInTheDocument();
    expect(updates).toHaveLength(0);
  });
});

describe('QuizBuilderClient new question', () => {
  it('needs two options and a ticked correct answer', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add a multiple-choice question' }));
    fireEvent.change(screen.getByRole('textbox', { name: /^Question/ }), { target: { value: 'Capital of Kenya?' } });
    fireEvent.change(screen.getByLabelText('Option 1'), { target: { value: 'Nairobi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add question' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Options: Give at least two options');
    expect(summary).toHaveTextContent('Correct answer: Tick the correct option');
    expect(inserts).toHaveLength(0);
  });

  it('reports a refused save (was silent)', async () => {
    insertResult = { data: null, error: { message: 'permission denied for table quiz_questions' } };
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add a short-answer question' }));
    fireEvent.change(screen.getByRole('textbox', { name: /^Question/ }), { target: { value: 'Name a river' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add question' }));
    expect(await screen.findByText(/Could not add the question: permission denied/)).toBeInTheDocument();
  });
});
