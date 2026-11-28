// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import PrefectsClient from './PrefectsClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const classRows = [{
  id: 'c1', name: 'Grade 5 Blue', grade_level: 5,
  prefect: {
    id: 'p1', class_id: 'c1', student_id: 's1', term_id: null, assigned_at: '2026-09-01T00:00:00Z',
    student: { admission_no: 'ADM001', user: { full_name: 'Amani Otieno' } },
  },
}];
const students = [
  { id: 's1', admission_no: 'ADM001', current_class_id: 'c1', user: { full_name: 'Amani Otieno' } },
  { id: 's2', admission_no: 'ADM002', current_class_id: 'c1', user: { full_name: 'Baraka Mwangi' } },
];

function setup() {
  render(
    <FeedbackProvider>
      <PrefectsClient initialClassRows={classRows} initialSchoolPrefects={[]} students={students} />
    </FeedbackProvider>,
  );
}

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockResolvedValue({});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('PrefectsClient', () => {
  it('does not revoke when the reason dialog is cancelled', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Revoke Amani Otieno, Grade 5 Blue' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(apiFetch).not.toHaveBeenCalled();
    expect(screen.getByText(/Amani Otieno · since/)).toBeInTheDocument();
  });

  it('revokes with the typed reason', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Revoke Amani Otieno, Grade 5 Blue' }));
    fireEvent.change(screen.getByLabelText('Reason (optional)'), { target: { value: 'Moved class' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Revoke' })); });
    expect(apiFetch).toHaveBeenCalledWith('/prefects/class/p1/revoke', { method: 'POST', body: JSON.stringify({ reason: 'Moved class' }) });
    expect(await screen.findByText('No Class Prefect')).toBeInTheDocument();
  });

  it('explains what is missing when assigning a School Prefect', async () => {
    setup();
    fireEvent.click(screen.getByRole('tab', { name: 'School Prefects' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assign School Prefect' }));
    const assign = screen.getByRole('button', { name: 'Assign' });
    expect(assign).toBeEnabled();
    fireEvent.click(assign);
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Role title');
    expect(summary).toHaveTextContent('Student');

    fireEvent.change(screen.getByLabelText(/Role title/), { target: { value: 'Head Boy' } });
    fireEvent.change(screen.getByLabelText(/^Student/), { target: { value: 'baraka' } });
    fireEvent.click(screen.getByRole('button', { name: /Baraka Mwangi/ }));
    apiFetch.mockResolvedValueOnce({
      id: 'sp1', student_id: 's2', role_title: 'Head Boy', term_id: null, assigned_at: '2026-11-28T00:00:00Z',
      revoked_at: null, revocation_reason: null, student: { admission_no: 'ADM002', user: { full_name: 'Baraka Mwangi' } },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/prefects/school', expect.objectContaining({
      body: JSON.stringify({ studentId: 's2', roleTitle: 'Head Boy', termId: null }),
    })));
  });
});
