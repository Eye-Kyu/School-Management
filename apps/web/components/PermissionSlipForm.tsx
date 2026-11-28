'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getCurrentUserRow } from '@/lib/supabase/currentUser';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import type { FieldErrors } from '@/lib/forms/fieldErrors';
import { todayLocalIso } from '@/lib/forms/localDateTime';

export type Slip = {
  id: string; title: string; description: string | null; one_time_code: string;
  response_deadline: string | null; created_at: string;
};

// No 0/O or 1/I/L: parents read the code off a note or an SMS and type it in.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A 6-character signing code. Was Math.random().toString(36).slice(2, 8),
 *  which could come out shorter and mixes 0/O and 1/l. */
export function generateSlipCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

const LABELS = { title: 'Title', description: 'Description', audience: 'Who it is for', classId: 'Class', deadline: 'Response deadline' };
const IDS = { title: 'slip-title', description: 'slip-description', audience: 'slip-audience', classId: 'slip-class', deadline: 'slip-deadline' };

export const SLIP_FIELDS = 'id, title, description, one_time_code, response_deadline, created_at';

/**
 * The create form shared by the admin page (school-wide or any class) and
 * the class teacher's page (fixed to their own class).
 */
export function PermissionSlipForm({
  fixedClass,
  classes = [],
  onCreated,
  onCancel,
}: {
  /** Class teacher: the slip is always for this class. */
  fixedClass?: { id: string; name: string };
  /** Admin: classes to choose from when the audience is one class. */
  classes?: { id: string; name: string }[];
  onCreated: (slip: Slip, ctx: { schoolId: string; userId: string }) => void | Promise<void>;
  onCancel: () => void;
}) {
  const supabase = createClient();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [audience, setAudience] = useState<'SCHOOL_WIDE' | 'CLASS'>(fixedClass ? 'CLASS' : 'SCHOOL_WIDE');
  const [classId, setClassId] = useState(fixedClass?.id ?? '');
  const [deadline, setDeadline] = useState('');
  // A fresh code for every form; it was generated once per page visit, so a
  // second slip reused the first one's code.
  const [code] = useState(generateSlipCode);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs: FieldErrors = {};
    if (!title.trim()) errs.title = 'Enter a title, e.g. Nairobi National Museum trip';
    if (!fixedClass && audience === 'CLASS' && !classId) errs.classId = 'Choose which class';
    if (deadline && deadline < todayLocalIso()) errs.deadline = 'Choose today or a later date';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    // Was users.select().maybeSingle() with no filter: with more than one user
    // in the school that returns nothing, so the slip was never saved.
    const me = await getCurrentUserRow('id, school_id');
    if (!me?.school_id) {
      setServerError('Could not confirm who you are. Sign in again and retry.');
      setSaving(false);
      return;
    }
    const { data, error } = await supabase.from('permission_slips').insert({
      school_id: me.school_id,
      created_by_id: me.id,
      title: title.trim(),
      description: desc.trim() || null,
      audience,
      target_class_id: audience === 'CLASS' ? classId : null,
      response_deadline: deadline || null,
      one_time_code: code,
    }).select(SLIP_FIELDS).single();
    if (error || !data) {
      setServerError(`Could not create the slip${error?.message ? `: ${error.message}` : '. Please try again.'}`);
      setSaving(false);
      return;
    }
    await onCreated(data as Slip, { schoolId: me.school_id, userId: me.id! });
    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
      <Field id={IDS.title} label={LABELS.title} error={errors.title} required>
        {(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={inputClass} />}
      </Field>
      <Field id={IDS.description} label={`${LABELS.description} (optional)`} hint="What parents are agreeing to: where, when, cost, what to bring." error={errors.description}>
        {(p) => <textarea {...p} value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} maxLength={2000} className={`${inputClass} resize-y`} />}
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {fixedClass ? (
          <p className="text-sm text-slate-700 sm:col-span-2">For parents of <strong>{fixedClass.name}</strong>.</p>
        ) : (
          <>
            <Field id={IDS.audience} label={LABELS.audience}>
              {(p) => (
                <select {...p} value={audience} onChange={(e) => { setAudience(e.target.value as 'SCHOOL_WIDE' | 'CLASS'); setClassId(''); }} className={inputClass}>
                  <option value="SCHOOL_WIDE">All parents</option>
                  <option value="CLASS">Parents of one class</option>
                </select>
              )}
            </Field>
            {audience === 'CLASS' ? (
              <Field id={IDS.classId} label={LABELS.classId} error={errors.classId} required>
                {(p) => (
                  <select {...p} value={classId} onChange={(e) => setClassId(e.target.value)} className={inputClass}>
                    <option value="">Choose a class</option>
                    {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
              </Field>
            ) : <div className="hidden sm:block" />}
          </>
        )}
        <Field id={IDS.deadline} label={`${LABELS.deadline} (optional)`} error={errors.deadline}>
          {(p) => <input {...p} type="date" min={todayLocalIso()} value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputClass} />}
        </Field>
        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-800">Signing code</p>
          <p className="min-h-10 flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-lg tracking-widest text-slate-900">{code}</p>
          <p className="text-sm text-slate-600">Share this with parents; they enter it to sign.</p>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button type="submit" loading={saving} loadingText="Creating…">Create slip</Button>
      </div>
    </form>
  );
}

const formatDeadline = (iso: string) =>
  new Date(`${iso}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export function SlipList({ slips, empty }: { slips: Slip[]; empty: string }) {
  if (slips.length === 0) {
    return <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">{empty}</div>;
  }
  return (
    <ul className="space-y-2">
      {slips.map((s) => (
        <li key={s.id} className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-slate-800">{s.title}</p>
              {s.description && <p className="text-sm text-slate-600 mt-0.5 whitespace-pre-line">{s.description}</p>}
              {s.response_deadline && <p className="text-xs text-slate-500 mt-1">Reply by {formatDeadline(s.response_deadline)}</p>}
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xs text-slate-500 mb-1">Signing code</p>
              <p className="font-mono font-bold text-slate-800 text-lg tracking-widest">{s.one_time_code}</p>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
