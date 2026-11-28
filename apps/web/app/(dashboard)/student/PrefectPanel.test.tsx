// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import PrefectPanel from './PrefectPanel';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));
const eqCalls: [string, unknown][] = [];
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (col: string, v: unknown) => { eqCalls.push([col, v]); return q; },
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: 's2', user: { full_name: 'Zawadi' } }, { id: 's1', user: { full_name: 'Amani' } }] }).then(res),
    };
    return { from: () => q };
  },
}));

beforeEach(() => {
  eqCalls.length = 0;
  apiFetch.mockReset().mockImplementation((path: string) => (path === '/prefects/me'
    ? Promise.resolve({ classPrefect: { id: 'cp1', classId: 'class-6', termId: null }, schoolPrefects: [], powers: { report_behavior_incident: true } })
    : Promise.resolve({})));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('PrefectPanel incident report', () => {
  it('lists only the Class Prefect’s own class, sorted by name', async () => {
    render(<PrefectPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Report a behaviour incident' }));
    await waitFor(() => expect(eqCalls).toContainEqual(['current_class_id', 'class-6']));
    await screen.findByRole('option', { name: 'Amani' });
    const options = within(screen.getByLabelText(/^Student/)).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Choose a student', 'Amani', 'Zawadi']);
  });

  it('explains what is missing instead of a disabled button', async () => {
    render(<PrefectPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Report a behaviour incident' }));
    fireEvent.change(screen.getByLabelText(/What happened/), { target: { value: 'Too short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Student: Choose the student');
    expect(summary).toHaveTextContent('at least 20 characters (11 to go)');
    expect(apiFetch).not.toHaveBeenCalledWith('/prefects/behavior-incidents', expect.anything());
  });
});
