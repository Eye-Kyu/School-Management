// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import AssignmentsTeacherClient from './AssignmentsTeacherClient';
import { FeedbackProvider } from '@/components/ui/Feedback';
import { todayLocalIso } from '@/lib/forms/localDateTime';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/lib/supabase/currentUser', () => ({ getCurrentUserRow: async () => ({ id: 'u1', school_id: 'sch1' }) }));
const insert = vi.fn();
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ from: () => ({ insert }) }) }));

beforeEach(() => {
  insert.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

function setup(assignments: Parameters<typeof AssignmentsTeacherClient>[0]['assignments'] = []) {
  render(
    <FeedbackProvider>
      <AssignmentsTeacherClient assignments={assignments} classes={[{ id: 'c1', name: 'Grade 5 Blue' }]} subjects={[]} terms={[]} teacherUserId="u1" />
    </FeedbackProvider>,
  );
}

describe('AssignmentsTeacherClient', () => {
  it('shows "Due today" on the due date, not "Overdue"', () => {
    setup([{ id: 'a1', title: 'Essay', description: null, due_date: todayLocalIso(), class: null, subject: null, term: null }]);
    expect(screen.getByText('Due today')).toBeInTheDocument();
    expect(screen.queryByText('Overdue')).not.toBeInTheDocument();
  });

  it('names missing fields instead of submitting', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'New assignment' }));
    fireEvent.change(screen.getByLabelText(/Max score/), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create assignment' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Title');
    expect(summary).toHaveTextContent('Class: Choose a class');
    expect(summary).toHaveTextContent('Due date: Choose the due date');
    expect(summary).toHaveTextContent('Max score: Enter a score above 0');
    expect(insert).not.toHaveBeenCalled();
  });
});
