// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import WelcomePage from './page';

const signInWithPassword = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signInWithPassword: (...a: unknown[]) => signInWithPassword(...a) } }),
}));
const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a), API_BASE: '/api' }));
const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }) }));

function visit(query: string) {
  window.history.replaceState({}, '', `/welcome${query}`);
  render(<WelcomePage />);
}

function route(handlers: Record<string, unknown>) {
  apiFetch.mockImplementation(async (path: string) => {
    if (path in handlers) {
      const h = handlers[path];
      if (h instanceof Error) throw h;
      return h;
    }
    return {};
  });
}

beforeEach(() => { apiFetch.mockReset(); signInWithPassword.mockReset(); replace.mockReset(); });
afterEach(() => cleanup());

describe('Welcome (invite link)', () => {
  it('shows the expired message when the link is invalid', async () => {
    route({ '/invites/preview': new Error('not found') });
    visit('?token=bad-token-1234567890');
    expect(await screen.findByRole('alert')).toHaveTextContent(/expired or was already used/);
  });

  it('shows the expired message when there is no token', async () => {
    visit('');
    expect(await screen.findByRole('alert')).toHaveTextContent(/expired or was already used/);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('sets the password and signs the account holder in', async () => {
    route({
      '/invites/preview': { fullName: 'Jane Teacher', schoolName: 'Hill School', purpose: 'SELF', loginId: null },
      '/invites/accept': { purpose: 'SELF', loginEmail: 'jane@hill.ac.ke' },
    });
    signInWithPassword.mockResolvedValue({ error: null });
    visit('?token=good-token-1234567890');

    expect(await screen.findByRole('heading', { name: 'Welcome, Jane Teacher' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Your password/), { target: { value: 'longenough' } });
    fireEvent.change(screen.getByLabelText(/Confirm password/), { target: { value: 'longenough' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set password and sign in' }));

    await waitFor(() => expect(signInWithPassword).toHaveBeenCalledWith({ email: 'jane@hill.ac.ke', password: 'longenough' }));
    expect(replace).toHaveBeenCalledWith('/');
    const acceptCall = apiFetch.mock.calls.find(([p]) => p === '/invites/accept')!;
    expect(JSON.parse(acceptCall[1].body)).toEqual({ token: 'good-token-1234567890', password: 'longenough' });
  });

  it('explains short and mismatched passwords before calling the API', async () => {
    route({ '/invites/preview': { fullName: 'Jane', schoolName: 'Hill', purpose: 'SELF', loginId: null } });
    visit('?token=good-token-1234567890');
    await screen.findByRole('heading', { name: 'Welcome, Jane' });

    fireEvent.change(screen.getByLabelText(/Your password/), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set password and sign in' }));
    expect(await screen.findByText(/at least 8 characters \(5 so far\)/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Your password/), { target: { value: 'longenough' } });
    fireEvent.change(screen.getByLabelText(/Confirm password/), { target: { value: 'different1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set password and sign in' }));
    expect(await screen.findByText(/don’t match/)).toBeInTheDocument();
    expect(apiFetch.mock.calls.some(([p]) => p === '/invites/accept')).toBe(false);
  });

  it("a guardian sets a student's password without being signed in as the student", async () => {
    route({
      '/invites/preview': { fullName: 'Amani Otieno', schoolName: 'Hill', purpose: 'STUDENT_VIA_GUARDIAN', loginId: 'adm001.hill@students.placeholder' },
      '/invites/accept': { purpose: 'STUDENT_VIA_GUARDIAN', loginId: 'adm001.hill@students.placeholder', studentName: 'Amani Otieno' },
    });
    visit('?token=good-token-1234567890');

    expect(await screen.findByRole('heading', { name: "Set up Amani Otieno's account" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Password for them/), { target: { value: 'longenough' } });
    fireEvent.change(screen.getByLabelText(/Confirm password/), { target: { value: 'longenough' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

    expect(await screen.findByRole('heading', { name: "Amani Otieno's account is ready" })).toBeInTheDocument();
    expect(screen.getAllByText('adm001.hill@students.placeholder').length).toBeGreaterThan(0);
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
