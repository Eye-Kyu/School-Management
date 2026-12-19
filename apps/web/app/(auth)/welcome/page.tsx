'use client';

// Invite landing page: /welcome?token=… from an account invite email/SMS.
//   SELF                  the account holder chooses a password, then is signed in
//   STUDENT_VIA_GUARDIAN  a guardian chooses the student's password; this browser
//                         is NOT signed in as the child, the page shows the
//                         child's sign-in ID instead
// The token is the only credential; the API validates it (invites.service.ts).

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';

type Preview = {
  fullName: string;
  schoolName: string;
  purpose: 'SELF' | 'STUDENT_VIA_GUARDIAN';
  loginId: string | null;
};

type Accepted =
  | { purpose: 'SELF'; loginEmail: string | null }
  | { purpose: 'STUDENT_VIA_GUARDIAN'; loginId: string | null; studentName: string };

const EXPIRED = 'This link has expired or was already used. Ask your school to send a new one.';

export default function WelcomePage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [doneForStudent, setDoneForStudent] = useState<{ name: string; loginId: string | null } | null>(null);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token');
    if (!t) { setLoadError(EXPIRED); return; }
    setToken(t);
    apiFetch<Preview>('/invites/preview', { method: 'POST', body: JSON.stringify({ token: t }) })
      .then(setPreview)
      .catch(() => setLoadError(EXPIRED));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError('');
    const next: typeof errors = {};
    if (password.length < 8) next.password = `Use at least 8 characters (${password.length} so far).`;
    else if (!confirm) next.confirm = 'Type the password again to confirm it.';
    else if (password !== confirm) next.confirm = 'The two passwords don’t match.';
    setErrors(next);
    if (next.password || next.confirm) {
      document.getElementById(next.password ? 'password' : 'confirm')?.focus();
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<Accepted>('/invites/accept', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      if (res.purpose === 'STUDENT_VIA_GUARDIAN') {
        setDoneForStudent({ name: res.studentName, loginId: res.loginId });
        return;
      }
      if (res.loginEmail) {
        const { error } = await createClient().auth.signInWithPassword({ email: res.loginEmail, password });
        if (!error) {
          apiFetch('/auth/events', { method: 'POST', body: JSON.stringify({ action: 'auth.login' }) }).catch(() => {});
          router.replace('/'); // middleware sends each role to its dashboard
          return;
        }
      }
      // Password is set even if the automatic sign-in didn't work.
      router.replace('/login');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const card = 'bg-white p-8 rounded-xl shadow-sm border border-slate-200';

  if (loadError) {
    return (
      <div className={`${card} text-center space-y-3`}>
        <h1 className="text-xl font-semibold">Link not valid</h1>
        <p role="alert" className="text-sm text-slate-600">{loadError}</p>
        <a href="/login" className="block text-sm text-slate-600 underline">Go to sign in</a>
      </div>
    );
  }

  if (!preview) {
    return <div className={card}><p role="status" className="text-sm text-slate-600">Checking your link…</p></div>;
  }

  if (doneForStudent) {
    return (
      <div className={`${card} text-center space-y-3`}>
        <div className="flex justify-center text-emerald-700"><Icon name="check" className="w-8 h-8" /></div>
        <h1 className="text-xl font-semibold">{doneForStudent.name}&apos;s account is ready</h1>
        <p className="text-sm text-slate-700">They sign in at this site with:</p>
        {doneForStudent.loginId && (
          <p className="font-mono text-base bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 break-all">
            {doneForStudent.loginId}
          </p>
        )}
        <p className="text-sm text-slate-700">and the password you just chose. Keep a note of both for them.</p>
      </div>
    );
  }

  const forStudent = preview.purpose === 'STUDENT_VIA_GUARDIAN';

  return (
    <div className={card}>
      <h1 className="text-2xl font-semibold mb-1">
        {forStudent ? `Set up ${preview.fullName}'s account` : `Welcome, ${preview.fullName}`}
      </h1>
      <p className="text-sm text-slate-600 mb-6">
        {forStudent
          ? `${preview.schoolName} has created a SKULI account for ${preview.fullName}. Choose the password they will sign in with.`
          : `${preview.schoolName} has created your SKULI account. Choose a password to finish.`}
      </p>
      {forStudent && preview.loginId && (
        <p className="text-sm text-slate-700 mb-4">
          Their sign-in ID: <span className="font-mono break-all">{preview.loginId}</span>
        </p>
      )}

      {serverError && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">
          {serverError}
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Field id="password" label={forStudent ? 'Password for them' : 'Your password'} hint="At least 8 characters." error={errors.password} required>
          {(p) => (
            <input {...p} type="password" autoComplete="new-password" value={password}
              onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          )}
        </Field>
        <Field id="confirm" label="Confirm password" error={errors.confirm} required>
          {(p) => (
            <input {...p} type="password" autoComplete="new-password" value={confirm}
              onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
          )}
        </Field>
        <Button type="submit" loading={saving} loadingText="Saving…" className="w-full">
          {forStudent ? 'Save password' : 'Set password and sign in'}
        </Button>
      </form>
    </div>
  );
}
