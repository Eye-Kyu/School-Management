'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/api';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { friendlyAuthError } from '@/lib/auth/authMessages';

// Skip static prerendering: see reset-password/page.tsx for rationale.
export const dynamic = 'force-dynamic';

function Eye() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOff() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" x2="22" y1="2" y2="22" />
    </svg>
  );
}

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<'password' | 'confirm' | null>(null);
  const [linkExpired, setLinkExpired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const supabase = createClient();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setErrorField(null); setLinkExpired(false);
    const fail = (msg: string, field: 'password' | 'confirm') => {
      setError(msg); setErrorField(field); document.getElementById(field)?.focus();
    };
    if (password.length < 8) return fail(`Use at least 8 characters (${password.length} so far).`, 'password');
    if (!confirm) return fail('Type the new password again to confirm it.', 'confirm');
    if (password !== confirm) return fail('The two passwords don’t match.', 'confirm');

    setLoading(true);
    const { error: authError } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (authError) {
      const msg = friendlyAuthError(authError.message);
      setError(msg);
      // An expired or reused link: give them the way back.
      setLinkExpired(msg.includes('expired or was already used'));
      return;
    }

    apiFetch('/auth/events', { method: 'POST', body: JSON.stringify({ action: 'auth.password_reset' }) }).catch(() => {});
    setDone(true);
    setTimeout(() => router.push('/login'), 2500);
  }

  if (done) {
    return (
      <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-200 text-center space-y-3">
        <div className="flex justify-center text-emerald-700"><Icon name="check" className="w-8 h-8" /></div>
        <h1 className="text-xl font-semibold">Password updated</h1>
        <p role="status" className="text-sm text-slate-600">Taking you to sign in… <a href="/login" className="underline">Go now</a></p>
      </div>
    );
  }

  return (
    <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-200">
      <h1 className="text-2xl font-semibold mb-1">Set new password</h1>
      <p className="text-sm text-slate-600 mb-6">Choose a password you haven't used before.</p>

      {error && (
        <p id="update-error" role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 mb-4">
          {error}
          {linkExpired && <> <a href="/reset-password" className="underline font-medium">Send a new link</a></>}
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            New password
          </label>
          <div className="relative mt-1">
            <input
              id="password" type={showPassword ? 'text' : 'password'} required value={password}
              aria-invalid={errorField === 'password' || undefined}
              aria-describedby={errorField === 'password' ? 'password-hint update-error' : 'password-hint'}
              autoComplete="new-password"
              onChange={(e) => setPassword(e.target.value)}
              className="block w-full rounded-md border border-slate-300 px-3 py-2 pr-10
                         text-base sm:text-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
            <button type="button" onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800 rounded-r-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900">
              {showPassword ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <p id="password-hint" className="mt-1 text-sm text-slate-600">At least 8 characters.</p>
        </div>
        <div>
          <label htmlFor="confirm" className="block text-sm font-medium text-slate-700">
            Confirm password
          </label>
          <div className="relative mt-1">
            <input
              id="confirm" type={showConfirm ? 'text' : 'password'} required value={confirm}
              aria-invalid={errorField === 'confirm' || undefined}
              aria-describedby={errorField === 'confirm' ? 'update-error' : undefined}
              autoComplete="new-password"
              onChange={(e) => setConfirm(e.target.value)}
              className="block w-full rounded-md border border-slate-300 px-3 py-2 pr-10
                         text-base sm:text-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
            <button type="button" onClick={() => setShowConfirm((v) => !v)}
              aria-label={showConfirm ? 'Hide confirmation' : 'Show confirmation'} aria-pressed={showConfirm}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800 rounded-r-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900">
              {showConfirm ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </div>
        <Button type="submit" loading={loading} loadingText="Saving…" className="w-full">Set password</Button>
      </form>
    </div>
  );
}
