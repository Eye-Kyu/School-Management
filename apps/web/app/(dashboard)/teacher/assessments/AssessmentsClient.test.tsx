// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import AssessmentsClient from './AssessmentsClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

const TERM = '33333333-3333-4333-8333-333333333333';
const CLASS = '22222222-2222-4222-8222-222222222222';
const SUBJECT = '44444444-4444-4444-8444-444444444444';

function setup() {
  render(
    <FeedbackProvider>
      <AssessmentsClient
        assessments={[]}
        classes={[{ id: CLASS, name: 'Grade 5 Blue' }]}
        classSubjectsMap={{ [CLASS]: [{ id: SUBJECT, name: 'Mathematics', code: 'MAT' }] }}
        terms={[{ id: TERM, name: 'Term 3' }]}
        currentTermId={TERM}
      />
    </FeedbackProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'New assessment' }));
}

beforeEach(() => {
  apiFetch.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('AssessmentsClient create form', () => {
  it('explains what is missing (Create used to do nothing)', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/Out of/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create assessment' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Subject: Choose a subject');
    expect(summary).toHaveTextContent('Assessment name');
    expect(summary).toHaveTextContent('Out of (marks): Enter a whole number of marks from 1 to 1,000');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('posts a valid assessment', async () => {
    apiFetch.mockResolvedValue({ id: 'a1', name: 'Mid-Term Test', max_marks: 50, assessment_date: null, created_at: '', term: null, class: null, subject: null });
    setup();
    fireEvent.change(screen.getByLabelText(/Subject/), { target: { value: SUBJECT } });
    fireEvent.change(screen.getByLabelText(/Assessment name/), { target: { value: ' Mid-Term Test ' } });
    fireEvent.change(screen.getByLabelText(/Out of/), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create assessment' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(JSON.parse(apiFetch.mock.calls[0]![1].body)).toEqual({
      termId: TERM, classId: CLASS, subjectId: SUBJECT, name: 'Mid-Term Test', maxMarks: 50,
    });
  });
});
