'use client';

import { Suspense } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { apiFetch, API_BASE } from '@/lib/api';
import posthog from 'posthog-js';
import { safeInternalPath } from '@/lib/utils/safeRedirect';
import { Button } from '@/components/ui/Button';
import { normalizePhone, PHONE_HINT } from '@/lib/forms/phone';
import { friendlyAuthError } from '@/lib/auth/authMessages';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Tab = 'email' | 'phone';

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

const ROLE_HOME: Record<string, string> = {
  ADMIN: '/admin',
  TEACHER: '/teacher',
  STUDENT: '/student',
  PARENT: '/parent',
  SUPER_ADMIN: '/super-admin',
};

// See docs/audits/posthog-capture-audit.md — identify() must use a hashed
// distinct ID, but the hash salt is server-only, so the hash is computed by
// GET /api/analytics/identity (the caller's own verified session, never a
// client-supplied ID) rather than here. Never blocks login/routing — a
// failure here just means this session isn't identified in PostHog.
async function identifyForAnalytics(): Promise<void> {
  const identity = await fetch('/api/analytics/identity')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null) as { hashedId: string; role: string; schoolId: string } | null;
  if (identity) {
    posthog.identify(identity.hashedId, { role: identity.role, school_id: identity.schoolId });
  }
}

function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  // Move focus to the code field once the code has been sent (a response to
  // the user's own action, not focus-grabbing on page load).
  const otpRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (otpSent) otpRef.current?.focus(); }, [otpSent]);
  const [error, setError] = useState('');
  // Which field the error is about, so it can be marked and described.
  const [errorField, setErrorField] = useState<'email' | 'password' | 'phone' | 'otp' | null>(null);
  const [loading, setLoading] = useState(false);
  function fail(message: string, field: typeof errorField = null) {
    setError(message);
    setErrorField(field);
    if (field) document.getElementById(field)?.focus();
  }

  const supabase = createClient();

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setErrorField(null);

    // Only check that something was entered. The shared EmailLoginInput
    // schema demands 8+ characters, which is a rule for SETTING a password;
    // enforcing it here locked out anyone whose password is older and
    // shorter (the profile page allowed 6 until recently). Supabase decides
    // whether the password is right.
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return fail('Enter your email address.', 'email');
    if (!EMAIL.test(trimmedEmail)) return fail('Enter a full email address, e.g. name@school.ac.ke', 'email');
    if (!password) return fail('Enter your password.', 'password');

    setLoading(true);
    const { data: { user }, error: authError } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
    setLoading(false);

    if (authError) {
      fail(friendlyAuthError(authError.message));
      fetch(`${API_BASE}/auth/failed-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail }),
      }).catch(() => {});
      return;
    }

    apiFetch('/auth/events', { method: 'POST', body: JSON.stringify({ action: 'auth.login' }) }).catch(() => {});

    const { data: userRow } = await supabase
      .from('users')
      .select('role')
      .eq('auth_id', user!.id)
      .maybeSingle();

    const role = userRow?.role as string | undefined;

    await identifyForAnalytics();
    posthog.capture('user_signed_in', { login_method: 'email' });

    // SA-25: only follow ?next= when it is a same-origin relative path.
    const next = safeInternalPath(searchParams.get('next'));
    const destination = next || (role && ROLE_HOME[role]) || '/';

    router.push(destination);
    // Bug 5 fix: force fresh render to avoid Next.js Router Cache serving
    // stale shared (dashboard) layout with previous user's name/role.
    router.refresh();
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setErrorField(null);
    // Accept 0712 345 678 etc.; Supabase needs +254712345678. The normalised
    // number is kept in state so verifyOtp() uses the same one.
    const normalized = normalizePhone(phone);
    if (!normalized.match(/^\+\d{7,15}$/)) {
      return fail(phone.trim() ? `Enter a valid phone number, ${PHONE_HINT}` : 'Enter your phone number.', 'phone');
    }
    setPhone(normalized);
    setLoading(true);
    const { error: authError } = await supabase.auth.signInWithOtp({
      phone: normalized,
      // Accounts are created by the school; an unknown number must not sign up.
      options: { shouldCreateUser: false },
    });
    setLoading(false);
    if (authError) { fail(friendlyAuthError(authError.message), 'phone'); return; }
    setOtpSent(true);
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setErrorField(null);
    if (!/^\d{6}$/.test(otp)) return fail('Enter the 6-digit code from the SMS.', 'otp');
    setLoading(true);
    const { data: { user }, error: authError } = await supabase.auth.verifyOtp({
      phone,
      token: otp,
      type: 'sms',
    });
    setLoading(false);
    if (authError) { fail(friendlyAuthError(authError.message), 'otp'); return; }

    apiFetch('/auth/events', { method: 'POST', body: JSON.stringify({ action: 'auth.login' }) }).catch(() => {});

    const { data: userRow } = await supabase
      .from('users')
      .select('role')
      .eq('auth_id', user!.id)
      .maybeSingle();

    const role = userRow?.role as string | undefined;

    await identifyForAnalytics();
    posthog.capture('user_signed_in', { login_method: 'phone_otp' });

    // SA-25: only follow ?next= when it is a same-origin relative path.
    const next = safeInternalPath(searchParams.get('next'));
    const destination = next || (role && ROLE_HOME[role]) || '/';

    router.push(destination);
    // Bug 5 fix: force fresh render to avoid Next.js Router Cache serving
    // stale shared (dashboard) layout with previous user's name/role.
    router.refresh();
  }

  return (
    <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-200">
      <h1 className="text-2xl font-semibold mb-1">Sign in</h1>
      <p className="text-sm text-slate-500 mb-6">
        Use the credentials your school admin gave you.
      </p>

      <div role="tablist" aria-label="Sign in with" className="flex rounded-lg border border-slate-200 p-1 mb-6 gap-1">
        {(['email', 'phone'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => { setTab(t); setError(''); setErrorField(null); setOtpSent(false); }}
            className={`flex-1 min-h-10 text-sm rounded-md transition-colors ${
              tab === t ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t === 'email' ? 'Email' : 'Phone (SMS code)'}
          </button>
        ))}
      </div>

      {error && (
        <p id="login-error" role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 mb-4">
          {error}
        </p>
      )}

      {tab === 'email' && (
        <form onSubmit={handleEmailLogin} noValidate className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="email" type="email" required value={email} aria-invalid={errorField === 'email' || undefined} aria-describedby={errorField === 'email' ? 'login-error' : undefined}
              autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@school.tld"
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2
                         text-base sm:text-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="password" type={showPassword ? 'text' : 'password'} required value={password} aria-invalid={errorField === 'password' || undefined} aria-describedby={errorField === 'password' ? 'login-error' : undefined}
                autoComplete="current-password"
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
          </div>
          <a href="/reset-password" className="inline-flex min-h-10 items-center text-sm text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline">
            Forgot password?
          </a>
          <Button type="submit" loading={loading} loadingText="Signing in…" className="w-full">
            Sign in
          </Button>
        </form>
      )}

      {tab === 'phone' && !otpSent && (
        <form onSubmit={handleSendOtp} noValidate className="space-y-4">
          <div>
            <label htmlFor="phone" className="block text-sm font-medium text-slate-700">
              Phone number
            </label>
            <input
              id="phone" type="tel" required value={phone}
              autoComplete="tel" aria-invalid={errorField === 'phone' || undefined} aria-describedby={errorField === 'phone' ? 'phone-hint login-error' : 'phone-hint'}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0712 345 678"
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2
                         text-base sm:text-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
            <p id="phone-hint" className="mt-1 text-sm text-slate-600">{PHONE_HINT}</p>
          </div>
          <Button type="submit" loading={loading} loadingText="Sending…" className="w-full">
            Send code
          </Button>
        </form>
      )}

      {tab === 'phone' && otpSent && (
        <form onSubmit={handleVerifyOtp} noValidate className="space-y-4">
          <p className="text-sm text-slate-600">
            Code sent to <strong>{phone}</strong>.
          </p>
          <div>
            <label htmlFor="otp" className="block text-sm font-medium text-slate-700">
              6-digit code
            </label>
            <input
              id="otp" type="text" inputMode="numeric" maxLength={6} required value={otp}
              autoComplete="one-time-code" ref={otpRef} aria-invalid={errorField === 'otp' || undefined} aria-describedby={errorField === 'otp' ? 'login-error' : undefined}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2
                         text-base sm:text-sm tracking-widest text-center focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <Button type="submit" loading={loading} loadingText="Verifying…" className="w-full">
            Verify &amp; sign in
          </Button>
          <button type="button" onClick={() => { setOtpSent(false); setOtp(''); setError(''); setErrorField(null); }}
            className="w-full min-h-10 text-sm text-slate-600 hover:text-slate-900">
            Use a different number
          </button>
        </form>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginPageInner />
    </Suspense>
  );
}
