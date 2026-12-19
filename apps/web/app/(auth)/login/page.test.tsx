// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import LoginPage from './page';

const signInWithPassword = vi.fn();
const signInWithOtp = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { signInWithPassword: (...a: unknown[]) => signInWithPassword(...a), signInWithOtp: (...a: unknown[]) => signInWithOtp(...a) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: 'PARENT' } }) }) }) }),
  }),
}));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn().mockResolvedValue({}), API_BASE: '/api' }));
vi.mock('posthog-js', () => ({ default: { identify: vi.fn(), capture: vi.fn() } }));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  signInWithPassword.mockReset();
  signInWithOtp.mockReset();
  push.mockReset();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Login', () => {
  it('lets an older, shorter password through to Supabase (the 8-char rule locked people out)', async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: 'a1' } }, error: null });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' jane@example.com ' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'abc123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalledWith({ email: 'jane@example.com', password: 'abc123' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/parent'));
  });

  it('explains a wrong password in plain words and marks nothing as a field error', async () => {
    signInWithPassword.mockResolvedValue({ data: { user: null }, error: { message: 'Invalid login credentials' } });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'jane@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That email and password don’t match');
  });

  it('flags a missing password on the field', async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'jane@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter your password.');
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it('sends the SMS code to a local number in +254 form', async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    render(<LoginPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Phone (SMS code)' }));
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '0712 345 678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await waitFor(() => expect(signInWithOtp).toHaveBeenCalledWith({ phone: '+254712345678', options: { shouldCreateUser: false } }));
    expect(await screen.findByLabelText('6-digit code')).toHaveFocus();
  });
});
