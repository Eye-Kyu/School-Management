'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { getCurrentUserRow } from '@/lib/supabase/currentUser';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';
import type { FieldErrors } from '@/lib/forms/fieldErrors';
import { daysUntil } from '@/lib/forms/localDateTime';

const LABELS = { title: 'Title', desc: 'Instructions', classId: 'Class', subjectId: 'Subject', termId: 'Term', dueDate: 'Due date', maxScore: 'Max score' };
const IDS = { title: 'asg-title', desc: 'asg-desc', classId: 'asg-class', subjectId: 'asg-subject', termId: 'asg-term', dueDate: 'asg-due', maxScore: 'asg-max' };


type Assignment = {
  id: string; title: string; description: string | null; due_date: string;
  class: { name: string } | null; subject: { name: string } | null; term: { name: string } | null;
};

export default function AssignmentsTeacherClient({
  assignments: initial, classes, subjects, terms, teacherUserId,
}: {
  assignments: Assignment[];
  classes: { id: string; name: string }[];
  subjects: { id: string; name: string }[];
  terms: { id: string; name: string; is_current: boolean }[];
  teacherUserId: string;
}) {
  const router = useRouter();
  const supabase = createClient();

  const [assignments, setAssignments] = useState(initial);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [termId, setTermId] = useState(terms.find((t) => t.is_current)?.id ?? '');
  const [dueDate, setDueDate] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const toast = useToast();

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs: FieldErrors = {};
    if (!title.trim()) errs.title = 'Enter a title for the assignment';
    if (!classId) errs.classId = 'Choose a class';
    if (!dueDate) errs.dueDate = 'Choose the due date';
    const max = maxScore.trim();
    if (max && !(Number(max) > 0 && Number(max) <= 1000)) errs.maxScore = 'Enter a score above 0 and up to 1,000, or leave it blank';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    const userRow = await getCurrentUserRow('id, school_id');
    const { data, error } = await supabase.from('assignments').insert({
      school_id: userRow?.school_id,
      class_id: classId,
      subject_id: subjectId || null,
      term_id: termId || null,
      created_by_id: userRow?.id,
      title: title.trim(),
      description: desc.trim() || null,
      due_date: dueDate,
      max_score: max ? Number(max) : null,
    }).select('id, title, description, due_date, created_at, class:classes(name), subject:subjects(name), term:terms(name)').single();

    if (error || !data) {
      setServerError(`Could not create the assignment${error?.message ? `: ${error.message}` : '. Please try again.'}`);
      setSaving(false);
      return;
    }
    toast.success(`${data.title} assigned`);
    setAssignments((p) => [...p, data as any]);
    setShowForm(false);
    setTitle(''); setDesc(''); setClassId(''); setSubjectId(''); setDueDate('');
    setSaving(false);
    router.refresh();
  }

  // Was the time left until 03:00 on the due date (UTC midnight), so an
  // assignment showed "Overdue" for most of the day it was due.
  function dueBadge(due: string) {
    const days = daysUntil(due);
    if (days < 0) return <span className="text-xs text-rose-700 font-medium">Overdue</span>;
    if (days === 0) return <span className="text-xs text-amber-800 font-medium">Due today</span>;
    if (days <= 3) return <span className="text-xs text-amber-800 font-medium">Due in {days} day{days === 1 ? '' : 's'}</span>;
    return <span className="text-xs text-slate-500">{new Date(due).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}</span>;
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          variant={showForm ? 'secondary' : 'primary'}
          aria-expanded={showForm}
          onClick={() => { setShowForm((v) => !v); setErrors({}); setServerError(null); }}
        >
          {showForm ? 'Cancel' : 'New assignment'}
        </Button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-semibold text-slate-800">New assignment</h2>
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <Field id={IDS.title} label={LABELS.title} error={errors.title} required>
            {(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={inputClass} />}
          </Field>
          <Field id={IDS.desc} label={`${LABELS.desc} (optional)`} error={errors.desc}>
            {(p) => <textarea {...p} value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} maxLength={5000} className={`${inputClass} resize-y`} />}
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.classId} label={LABELS.classId} error={errors.classId} required>
              {(p) => (
                <select {...p} value={classId} onChange={(e) => setClassId(e.target.value)} className={inputClass}>
                  <option value="">Choose a class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.subjectId} label={`${LABELS.subjectId} (optional)`} error={errors.subjectId}>
              {(p) => (
                <select {...p} value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={inputClass}>
                  <option value="">None</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.termId} label={`${LABELS.termId} (optional)`} error={errors.termId}>
              {(p) => (
                <select {...p} value={termId} onChange={(e) => setTermId(e.target.value)} className={inputClass}>
                  <option value="">None</option>
                  {terms.map((t) => <option key={t.id} value={t.id}>{t.name}{t.is_current ? ' (current)' : ''}</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.dueDate} label={LABELS.dueDate} error={errors.dueDate} required>
              {(p) => <input {...p} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.maxScore} label={`${LABELS.maxScore} (optional)`} error={errors.maxScore}>
              {(p) => <input {...p} type="number" inputMode="decimal" min="1" step="any" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} className={inputClass} />}
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowForm(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={saving} loadingText="Creating…">Create assignment</Button>
          </div>
        </form>
      )}

      {assignments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          No assignments yet. Create one above.
        </div>
      ) : (
        <div className="space-y-2">
          {assignments.map((a) => (
            <Link key={a.id} href={`/teacher/assignments/${a.id}`}
              className="flex items-center gap-4 bg-white border border-slate-200 rounded-xl px-5 py-3 hover:shadow-sm transition-shadow">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-slate-800 truncate">{a.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {(a.class as any)?.name ?? '—'}
                  {(a.subject as any)?.name ? ` · ${(a.subject as any).name}` : ''}
                  {(a.term as any)?.name ? ` · ${(a.term as any).name}` : ''}
                </p>
              </div>
              {dueBadge(a.due_date)}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
