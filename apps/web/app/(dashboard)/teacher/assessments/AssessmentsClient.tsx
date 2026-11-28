'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { CreateAssessmentInput } from '@school-manager/types';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';

const LABELS = {
  termId: 'Term', classId: 'Class', subjectId: 'Subject', name: 'Assessment name',
  maxMarks: 'Out of (marks)', assessmentDate: 'Date',
};
const IDS = {
  termId: 'asmt-term', classId: 'asmt-class', subjectId: 'asmt-subject', name: 'asmt-name',
  maxMarks: 'asmt-max', assessmentDate: 'asmt-date',
};

type Assessment = {
  id: string;
  name: string;
  max_marks: number;
  assessment_date: string | null;
  created_at: string;
  term: { id: string; name: string } | null;
  class: { id: string; name: string } | null;
  subject: { id: string; name: string; code: string } | null;
};

type ClassOption = { id: string; name: string };
type SubjectOption = { id: string; name: string; code: string };
type TermOption = { id: string; name: string };

export default function AssessmentsClient({
  assessments: initialAssessments,
  classes,
  classSubjectsMap,
  terms,
  currentTermId,
}: {
  assessments: Assessment[];
  classes: ClassOption[];
  classSubjectsMap: Record<string, SubjectOption[]>;
  terms: TermOption[];
  currentTermId: string | null;
}) {
  const [assessments, setAssessments] = useState(initialAssessments);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  // Form state
  const [termId, setTermId] = useState(currentTermId ?? terms[0]?.id ?? '');
  const [classId, setClassId] = useState(classes[0]?.id ?? '');
  const [subjectId, setSubjectId] = useState('');
  const [name, setName] = useState('');
  const [maxMarks, setMaxMarks] = useState('100');
  const [assessmentDate, setAssessmentDate] = useState('');

  const subjects = classId ? (classSubjectsMap[classId] ?? []) : [];

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    // Was: a silent return when anything was missing, so Create did nothing.
    const result = CreateAssessmentInput.safeParse({
      termId,
      classId,
      subjectId,
      name: name.trim(),
      maxMarks: maxMarks.trim() === '' ? undefined : Number(maxMarks),
      assessmentDate: assessmentDate || undefined,
    });
    if (!result.success) {
      setErrors(fieldErrors(result.error, {
        termId: terms.length ? 'Choose a term' : 'No term is set up yet. Ask your school admin to add one.',
        classId: 'Choose a class',
        subjectId: subjects.length || !classId ? 'Choose a subject' : 'You have no subjects in this class',
        name: 'Enter a name, e.g. Mid-Term Test',
        maxMarks: 'Enter a whole number of marks from 1 to 1,000',
        assessmentDate: 'Enter a full date',
      }));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const created = await apiFetch<Assessment>('/assessments', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      toast.success(`${created.name ?? 'Assessment'} created`);
      setAssessments((prev) => [created as any, ...prev]);
      setShowForm(false);
      setName('');
      setMaxMarks('100');
      setAssessmentDate('');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not create the assessment. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleDelete(id: string) {
    if (!(await confirm({ title: 'Delete this assessment?', body: 'All of its scores will be deleted too.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    setDeleting(id);
    try {
      await apiFetch(`/assessments/${id}`, { method: 'DELETE' });
      setAssessments((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the assessment');
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">{assessments.length} assessment{assessments.length !== 1 ? 's' : ''}</p>
        <Button
          variant={showForm ? 'secondary' : 'primary'}
          aria-expanded={showForm}
          onClick={() => { setShowForm((v) => !v); setErrors({}); setServerError(null); }}
        >
          {showForm ? 'Cancel' : 'New assessment'}
        </Button>
      </div>

      {/* Create form */}
      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-800">New assessment</h2>
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field id={IDS.termId} label={LABELS.termId} error={errors.termId} required>
              {(p) => (
                <select {...p} value={termId} onChange={(e) => setTermId(e.target.value)} className={inputClass}>
                  {terms.length === 0 && <option value="">No terms set up</option>}
                  {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.classId} label={LABELS.classId} error={errors.classId} required>
              {(p) => (
                <select {...p} value={classId} onChange={(e) => { setClassId(e.target.value); setSubjectId(''); }} className={inputClass}>
                  <option value="">Choose a class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </Field>
            <Field
              id={IDS.subjectId}
              label={LABELS.subjectId}
              hint={classId && subjects.length === 0 ? 'You don’t teach any subject in this class.' : undefined}
              error={errors.subjectId}
              required
            >
              {(p) => (
                <select {...p} value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={inputClass}>
                  <option value="">{classId ? 'Choose a subject' : 'Choose a class first'}</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.name} label={LABELS.name} error={errors.name} required>
              {(p) => <input {...p} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mid-Term Test" maxLength={100} className={inputClass} />}
            </Field>
            <Field id={IDS.maxMarks} label={LABELS.maxMarks} error={errors.maxMarks} required>
              {(p) => <input {...p} type="number" inputMode="numeric" min={1} max={1000} step={1} value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.assessmentDate} label={`${LABELS.assessmentDate} (optional)`} error={errors.assessmentDate}>
              {(p) => <input {...p} type="date" value={assessmentDate} onChange={(e) => setAssessmentDate(e.target.value)} className={inputClass} />}
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={saving} loadingText="Creating…">Create assessment</Button>
          </div>
        </form>
      )}

      {/* Assessments list */}
      {assessments.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-12 text-center text-sm text-slate-600">
          No assessments yet. Create one above.
        </div>
      ) : (
        <div className="space-y-2">
          {assessments.map((a) => (
            <div
              key={a.id}
              className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex items-center justify-between gap-4 shadow-sm"
            >
              <Link href={`/teacher/assessments/${a.id}`} className="flex-1 min-w-0 group">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-medium text-sm text-slate-800 group-hover:text-violet-700 transition-colors">
                    {a.name}
                  </span>
                  <span className="text-xs bg-violet-50 text-violet-700 rounded-full px-2 py-0.5">
                    {a.subject?.name ?? '—'} · {a.class?.name ?? '—'}
                  </span>
                  {a.term && (
                    <span className="text-xs bg-slate-100 text-slate-600 rounded-full px-2 py-0.5">
                      {a.term.name}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Out of {a.max_marks}
                  {a.assessment_date ? ` · ${new Date(`${a.assessment_date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                </p>
              </Link>
              <div className="flex items-center gap-3 shrink-0">
                <Link
                  href={`/teacher/assessments/${a.id}`}
                  className="min-h-9 inline-flex items-center px-2 rounded-lg text-xs text-violet-700 hover:text-violet-900 hover:bg-violet-50 font-medium"
                >
                  Enter marks
                </Link>
                <button
                  onClick={() => handleDelete(a.id)}
                  disabled={deleting === a.id}
                  aria-label={`Delete ${a.name}`}
                  aria-busy={deleting === a.id || undefined}
                  className="min-h-9 px-2 rounded-lg text-xs text-rose-700 hover:text-rose-900 hover:bg-rose-50 disabled:opacity-40 transition-colors"
                >
                  {deleting === a.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
