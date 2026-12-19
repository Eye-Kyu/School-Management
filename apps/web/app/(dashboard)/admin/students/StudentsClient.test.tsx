// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import StudentsClient from './StudentsClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const classes = [{ id: '22222222-2222-4222-8222-222222222222', name: 'Grade 5 Blue', grade_level: 5 }];

function setup() {
  render(<FeedbackProvider><StudentsClient initialStudents={[]} classes={classes} /></FeedbackProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Enrol student' }));
}

beforeEach(() => {
  apiFetch.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('StudentsClient enrol form', () => {
  it('flags missing and invalid fields without posting', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/Date of birth/), { target: { value: '2999-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enrol student' }));

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Full name');
    expect(summary).toHaveTextContent('Admission number');
    expect(screen.getByLabelText(/Date of birth/)).toHaveAccessibleDescription('Date of birth cannot be in the future');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('posts trimmed values with a normalised phone and drops blank optionals', async () => {
    apiFetch.mockResolvedValue({
      id: 's1', admission_no: 'ADM010', user_id: 'u1',
      invite: { kind: 'SET_PASSWORD', link: 'http://x/welcome?token=t', deliveredTo: [], delivered: false, waitingForGuardian: true },
    });
    setup();
    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: '  John Kamau ' } });
    fireEvent.change(screen.getByLabelText(/Admission number/), { target: { value: 'ADM010' } });
    fireEvent.change(screen.getByLabelText(/^Phone/), { target: { value: '0712345678' } });
    fireEvent.change(screen.getByLabelText(/^Class/), { target: { value: classes[0]!.id } });
    fireEvent.change(screen.getByLabelText(/County$/), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enrol student' }));

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/students', expect.objectContaining({ method: 'POST' })));
    expect(JSON.parse(apiFetch.mock.calls[0]![1].body)).toEqual({
      fullName: 'John Kamau', admissionNo: 'ADM010', phone: '+254712345678', classId: classes[0]!.id,
    });
    // No password on screen: the set-up link waits for a guardian.
    expect(await screen.findByText(/goes to their parent or guardian automatically/)).toBeInTheDocument();
    expect(screen.getByText('http://x/welcome?token=t')).toBeInTheDocument();
  });
});
