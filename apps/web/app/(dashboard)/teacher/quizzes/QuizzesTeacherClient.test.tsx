// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import QuizzesTeacherClient from './QuizzesTeacherClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }));
vi.mock('@/lib/supabase/currentUser', () => ({ getCurrentUserRow: async () => ({ id: 'u1', school_id: 'sch1' }) }));

let insertResult: { data: unknown; error: { message: string } | null };
let updateResult: { error: { message: string } | null };
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({
      insert: () => ({ select: () => ({ single: async () => insertResult }) }),
      update: () => ({ eq: async () => updateResult }),
    }),
  }),
}));

const quiz = {
  id: 'q1', title: 'Fractions', is_published: false, time_limit_mins: null, closes_at: null,
  class_id: 'c1', subject_id: null, linkedAssessmentId: null, class: { name: 'Grade 5 Blue' }, subject: null,
};

function setup(quizzes = [quiz]) {
  render(
    <FeedbackProvider>
      <QuizzesTeacherClient quizzes={quizzes} classes={[{ id: 'c1', name: 'Grade 5 Blue' }]} subjects={[]} terms={[]} />
    </FeedbackProvider>,
  );
}

beforeEach(() => {
  apiFetch.mockReset();
  push.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('QuizzesTeacherClient', () => {
  it('names missing fields on create', async () => {
    setup([]);
    fireEvent.click(screen.getByRole('button', { name: 'New quiz' }));
    fireEvent.click(screen.getByLabelText('Count toward term grade'));
    fireEvent.click(screen.getByRole('button', { name: 'Create & add questions' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Title');
    expect(summary).toHaveTextContent('Class: Choose a class');
    expect(summary).toHaveTextContent('Max marks for assessment: Set max marks');
  });

  it('reports a failed gradebook link (was hidden when the form closed) and opens the builder', async () => {
    insertResult = { data: { ...quiz, id: 'q2', title: 'Decimals' }, error: null };
    apiFetch.mockRejectedValue(new Error('Term not found'));
    setup([]);
    fireEvent.click(screen.getByRole('button', { name: 'New quiz' }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Decimals' } });
    fireEvent.change(screen.getByLabelText(/^Class/), { target: { value: 'c1' } });
    fireEvent.click(screen.getByLabelText('Count toward term grade'));
    fireEvent.change(screen.getByLabelText(/Max marks for assessment/), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create & add questions' }));

    expect(await screen.findByText(/Quiz created, but it couldn’t be added to the gradebook \(Term not found\)/)).toBeInTheDocument();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/teacher/quizzes/q2'));
  });

  it('keeps the quiz a draft when publishing is refused', async () => {
    updateResult = { error: { message: 'Quiz has no questions' } };
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Publish Fractions' }));
    expect(await screen.findByText('Could not publish the quiz: Quiz has no questions')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
  });
});
