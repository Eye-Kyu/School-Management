'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@school-manager/ui';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

const MIN_DESCRIPTION = 20;

type PrefectStatus = {
  classPrefect: { id: string; classId: string; termId: string | null } | null;
  schoolPrefects: { id: string; role_title: string; term_id: string | null }[];
  powers: Record<string, boolean>;
};

type RosterStudent = { id: string; name: string };

// Self-contained: fetches its own status so it can be dropped into the
// student dashboard without extra server-side plumbing. Renders nothing at
// all for a non-prefect student.
export default function PrefectPanel() {
  const [status, setStatus] = useState<PrefectStatus | null>(null);
  const [showIncidentForm, setShowIncidentForm] = useState<'CLASS' | 'SCHOOL' | null>(null);
  const [showMessageForm, setShowMessageForm] = useState<'CLASS_TEACHER' | 'ADMIN' | null>(null);

  useEffect(() => {
    apiFetch<PrefectStatus>('/prefects/me').then(setStatus).catch(() => setStatus(null));
  }, []);

  if (!status || (!status.classPrefect && status.schoolPrefects.length === 0)) return null;

  const canReportClass = !!status.classPrefect && status.powers['report_behavior_incident'];
  const canReportSchool = status.schoolPrefects.length > 0 && status.powers['report_behavior_incident_school_wide'];
  const canMessageTeacher = !!status.classPrefect && status.powers['compose_message_to_class_teacher'];
  const canMessageAdmin = status.schoolPrefects.length > 0 && status.powers['compose_message_to_admin'];

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        {status.classPrefect && <Badge variant="classPrefect">Class Prefect</Badge>}
        {status.schoolPrefects.map((sp) => (
          <Badge key={sp.id} variant="schoolPrefect">{sp.role_title}</Badge>
        ))}
        <Link href="/prefect-role-info" className="text-sm text-slate-600 hover:text-slate-900 underline">About this role</Link>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {status.classPrefect && status.powers['view_class_behavior_leaderboard'] && (
          <Link href="/leaderboard" className="min-h-10 inline-flex items-center text-sm font-medium border border-slate-300 px-3 rounded-lg hover:bg-slate-50">
            View class leaderboard
          </Link>
        )}
        {(canReportClass || canReportSchool) && (
          <button onClick={() => setShowIncidentForm(canReportSchool ? 'SCHOOL' : 'CLASS')}
            className="min-h-10 text-sm font-medium bg-slate-900 text-white px-3 rounded-lg hover:bg-slate-700">
            Report a behaviour incident
          </button>
        )}
        {canMessageTeacher && (
          <button onClick={() => setShowMessageForm('CLASS_TEACHER')}
            className="min-h-10 inline-flex items-center text-sm font-medium border border-slate-300 px-3 rounded-lg hover:bg-slate-50">
            Message your Class Teacher
          </button>
        )}
        {canMessageAdmin && (
          <button onClick={() => setShowMessageForm('ADMIN')}
            className="min-h-10 inline-flex items-center text-sm font-medium border border-slate-300 px-3 rounded-lg hover:bg-slate-50">
            Message a School Admin
          </button>
        )}
      </div>

      {showIncidentForm && (
        <IncidentForm scope={showIncidentForm} classId={status.classPrefect?.classId ?? null} onClose={() => setShowIncidentForm(null)} />
      )}
      {showMessageForm && (
        <MessageForm target={showMessageForm} onClose={() => setShowMessageForm(null)} />
      )}
    </div>
  );
}

const CATEGORIES = ['academic', 'attendance', 'citizenship', 'leadership', 'other'] as const;

function IncidentForm({ scope, classId, onClose }: { scope: 'CLASS' | 'SCHOOL'; classId: string | null; onClose: () => void }) {
  const [students, setStudents] = useState<RosterStudent[] | null>(null);
  const [studentId, setStudentId] = useState('');
  const [category, setCategory] = useState<typeof CATEGORIES[number]>('other');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    import('@/lib/supabase/client').then(({ createClient }) => {
      const supabase = createClient();
      let query = supabase.from('students').select('id, user:users!inner(full_name)').eq('is_active', true);
      // A Class Prefect reports on their own class. The query used to select
      // current_class_id without filtering on it, so the list was every
      // student the prefect could see.
      if (scope === 'CLASS' && classId) query = query.eq('current_class_id', classId);
      query.then(({ data }) => {
        setStudents(((data ?? []) as unknown as { id: string; user: { full_name?: string } | null }[])
          .map((s) => ({ id: s.id, name: s.user?.full_name ?? '' }))
          .sort((a, b) => a.name.localeCompare(b.name)));
      });
    });
  }, [scope, classId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const errs: FieldErrors = {};
    if (!studentId) errs.studentId = 'Choose the student';
    const n = description.trim().length;
    if (n < MIN_DESCRIPTION) errs.description = n === 0 ? 'Describe what happened' : `Add a little more detail: at least ${MIN_DESCRIPTION} characters (${MIN_DESCRIPTION - n} to go)`;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSubmitting(true);
    try {
      await apiFetch('/prefects/behavior-incidents', {
        method: 'POST',
        body: JSON.stringify({ studentId, category, description: description.trim() }),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-base sm:text-sm text-emerald-800">
        Report sent. Your {scope === 'CLASS' ? 'Class Teacher' : 'school admin'} has been told.
        <button onClick={onClose} className="ml-2 underline">Close</button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
      <ErrorSummary errors={errors} labels={{ studentId: 'Student', description: 'What happened' }} ids={{ studentId: 'prefect-incident-student', description: 'prefect-incident-description' }} message={error} />
      <Field id="prefect-incident-student" label="Student" error={errors.studentId} required>
        {(p) => (
          <select {...p} value={studentId} onChange={(e) => setStudentId(e.target.value)} className={inputClass}>
            <option value="">{students === null ? 'Loading students…' : 'Choose a student'}</option>
            {(students ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </Field>
      <Field id="prefect-incident-category" label="Category">
        {(p) => (
          <select {...p} value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className={`${inputClass} capitalize`}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </Field>
      <Field id="prefect-incident-description" label="What happened" hint={`At least ${MIN_DESCRIPTION} characters (${description.trim().length} so far).`} error={errors.description} required>
        {(p) => <textarea {...p} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={2000} className={`${inputClass} resize-y`} />}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" loading={submitting} loadingText="Sending…">Send report</Button>
        <Button variant="ghost" onClick={onClose} disabled={submitting}>Cancel</Button>
      </div>
    </form>
  );
}

function MessageForm({ target, onClose }: { target: 'CLASS_TEACHER' | 'ADMIN'; onClose: () => void }) {
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const who = target === 'CLASS_TEACHER' ? 'your Class Teacher' : 'the school admin';

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const errs: FieldErrors = body.trim() ? {} : { body: 'Write your message' };
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    try {
      await apiFetch(target === 'CLASS_TEACHER' ? '/prefects/message/class-teacher' : '/prefects/message/admin', {
        method: 'POST',
        body: JSON.stringify({ body: body.trim() }),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the message. Please try again.');
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-base sm:text-sm text-emerald-800">
        Message sent to {who}. They see it in their notifications; it isn&apos;t a chat they can reply to here.
        <button onClick={onClose} className="ml-2 underline">Close</button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSend} noValidate className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
      <ErrorSummary errors={errors} labels={{ body: 'Message' }} ids={{ body: 'prefect-message-body' }} message={error} />
      <Field id="prefect-message-body" label={`Message to ${who}`} hint="Sent as a one-way notification, not a chat: they can't reply through this." error={errors.body} required>
        {(p) => <textarea {...p} value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={2000} className={`${inputClass} resize-y`} />}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" loading={sending} loadingText="Sending…">Send</Button>
        <Button variant="ghost" onClick={onClose} disabled={sending}>Cancel</Button>
      </div>
    </form>
  );
}
