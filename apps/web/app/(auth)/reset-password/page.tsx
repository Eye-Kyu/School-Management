'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { friendlyAuthError } from '@/lib/auth/authMessages';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Skip static prerendering: this page creates a Supabase client at render
// time, which requires NEXT_PUBLIC_SUPABASE_URL/ANON_KEY to be present.
// Forcing dynamic rendering avoids build-time failures if those env vars
// aren't injected during the build step, and this page has no static content
// worth pre-rendering anyway.
export const dynamic = 'force-dynamic';

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const supabase = createClient();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const trimmed = email.trim();
    if (!EMAIL.test(trimmed)) {
      setError(trimmed ? 'Enter a full email address, e.g. name@school.ac.ke' : 'Enter the email address you sign in with.');
      document.getElementById('email')?.focus();
      return;
    }
    setLoading(true);

    const { error: authError } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/update-password`,
    });

    setLoading(false);

    if (authError) {
      setError(friendlyAuthError(authError.message));
      return;
    }

    setSent(true);
  }

  if (sent) {
    return (
      <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-200 text-center space-y-3">
        <div className="flex justify-center text-slate-700"><Icon name="mail" className="w-10 h-10" /></div>
        <h1 className="text-xl font-semibold">Check your email</h1>
        <p className="text-sm text-slate-500">
          If <strong>{email.trim()}</strong> has an account, a reset link is on its way. Open it on this
          device to set a new password. It can take a few minutes; check your spam folder too.
        </p>
        <a href="/login" className="block text-sm text-slate-600 hover:text-slate-900 pt-2">
          Back to sign in
        </a>
      </div>
    );
  }

  return (
    <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-200">
      <h1 className="text-2xl font-semibold mb-1">Reset password</h1>
      <p className="text-sm text-slate-500 mb-6">
        Enter your email and we'll send a reset link.
      </p>

      {error && (
        <p id="reset-error" role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 mb-4">
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Email
          </label>
          <input
            id="email" type="email" required value={email}
            aria-invalid={error ? true : undefined} aria-describedby={error ? 'reset-error' : undefined}
            autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@school.tld"
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2
                       text-base sm:text-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
        <Button type="submit" loading={loading} loadingText="Sending…" className="w-full">Send reset link</Button>
        <a href="/login" className="block text-sm text-center text-slate-600 hover:text-slate-900">
          Back to sign in
        </a>
      </form>
    </div>
  );
}
