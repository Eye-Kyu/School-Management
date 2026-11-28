// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import HomeworkClient from './HomeworkClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const CLASS = '22222222-2222-4222-8222-222222222222';
const terms = [{ id: 't1', name: 'Term 3', is_current: true, start_date: '2099-01-01', end_date: '2099-12-31' }];

function setup() {
  render(
    <FeedbackProvider>
      <HomeworkClient assignments={[]} classes={[{ id: CLASS, name: 'Grade 5 Blue' }]} subjects={[]} terms={terms} />
    </FeedbackProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));
}

beforeEach(() => {
  apiFetch.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('HomeworkClient assign form', () => {
  it('opens as a labelled dialog and names what is missing', async () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Assign homework' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Count toward term grade'));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Title / instruction');
    expect(summary).toHaveTextContent('Due date: Choose the due date');
    expect(summary).toHaveTextContent('Max score: Set a max score to count this toward the term grade');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('keeps the new homework when only the gradebook link fails, so it is not created twice', async () => {
    apiFetch
      .mockResolvedValueOnce({
        id: 'h1', title: 'Workbook pg 24', description: null, due_date: '2099-03-05', class_id: CLASS,
        subject_id: null, max_score: 10, linkedAssessmentId: null, class: { name: 'Grade 5 Blue' }, subject: null,
      })
      .mockRejectedValueOnce(new Error('No term covers this date'));
    setup();
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Workbook pg 24' } });
    fireEvent.change(screen.getByLabelText(/Due date/), { target: { value: '2099-03-05' } });
    fireEvent.change(screen.getByLabelText(/Max score/), { target: { value: '10' } });
    fireEvent.click(screen.getByLabelText('Count toward term grade'));
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));

    expect(await screen.findByText(/Homework assigned, but it couldn’t be added to the gradebook \(No term covers this date\)/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Workbook pg 24')).toBeInTheDocument();
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
  });
});
