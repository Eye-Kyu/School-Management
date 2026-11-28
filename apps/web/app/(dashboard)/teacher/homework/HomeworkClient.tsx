'use client';

import { Fragment, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';
import { CreateHomeworkInput } from '@school-manager/types';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';

const LABELS = {
  title: 'Title / instruction', description: 'Additional notes', classId: 'Class', subjectId: 'Subject',
  dueDate: 'Due date', maxScore: 'Max score', assessmentMaxMarks: 'Max marks for assessment',
};
const IDS = {
  title: 'hw-title', description: 'hw-notes', classId: 'hw-class', subjectId: 'hw-subject',
  dueDate: 'hw-due', maxScore: 'hw-max', assessmentMaxMarks: 'hw-asmt-max',
};

type Assignment = {
  id: string;
  title: string;
  description: string | null;
  due_date: string;
  class_id: string;
  subject_id: string | null;
  max_score: number | null;
  linkedAssessmentId: string | null;
  class: { name: string } | null;
  subject: { name: string } | null;
};

type ClassOption = { id: string; name: string };
type SubjectOption = { id: string; name: string };
type TermOption = { id: string; name: string; is_current: boolean; start_date: string; end_date: string };

type LinkPreview = {
  preview: true;
  kind: 'retroactive_rollup' | 'recompute';
  gradedCount: number;
  ungradedCount: number;
  sampleGrades: { studentName: string; normalizedScore: number }[];
};

function isOverdue(dueDate: string) {
  return new Date(dueDate) < new Date(new Date().toDateString());
}

// Best-effort term match for a given date, falling back to the current term.
function inferTermId(dateStr: string, terms: TermOption[]): string {
  const d = new Date(dateStr);
  const match = terms.find((t) => d >= new Date(t.start_date) && d <= new Date(t.end_date));
  return match?.id ?? terms.find((t) => t.is_current)?.id ?? terms[0]?.id ?? '';
}

export default function HomeworkClient({
  assignments: initial,
  classes,
  subjects,
  terms,
}: {
  assignments: Assignment[];
  classes: ClassOption[];
  subjects: SubjectOption[];
  terms: TermOption[];
}) {
  const router = useRouter();
  const [assignments, setAssignments] = useState(initial);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [maxScore, setMaxScore] = useState('');
  const [countTowardGrade, setCountTowardGrade] = useState(false);
  const [assessmentName, setAssessmentName] = useState('');
  const [assessmentMaxMarks, setAssessmentMaxMarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const dialogTitleId = useId();

  useEscapeKey(showForm && !saving, () => setShowForm(false));

  function openForm() {
    setTitle(''); setDescription(''); setClassId(classes[0]?.id ?? '');
    setSubjectId(''); setDueDate(''); setMaxScore('');
    setCountTowardGrade(false); setAssessmentName(''); setAssessmentMaxMarks('');
    setErrors({}); setServerError(null);
    setShowForm(true);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const result = CreateHomeworkInput.safeParse({
      classId,
      subjectId: subjectId || undefined,
      title: title.trim(),
      description: description.trim() || undefined,
      dueDate,
      maxScore: maxScore.trim() ? Number(maxScore) : undefined,
    });
    const errs: FieldErrors = result.success ? {} : fieldErrors(result.error, {
      title: 'Say what students should do, e.g. Workbook pg 24–26',
      description: 'Keep the notes under 2,000 characters',
      classId: 'Choose a class',
      dueDate: 'Choose the due date',
      maxScore: 'Enter a score above 0 and up to 1,000, or leave it blank',
    });
    if (countTowardGrade) {
      if (!maxScore.trim()) errs.maxScore = 'Set a max score to count this toward the term grade';
      const m = assessmentMaxMarks.trim();
      if (m && !(Number.isInteger(Number(m)) && Number(m) >= 1 && Number(m) <= 1000)) {
        errs.assessmentMaxMarks = 'Enter a whole number from 1 to 1,000, or leave it blank';
      }
    }
    if (!result.success || Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});

    setSaving(true);
    let created: Assignment;
    try {
      created = await apiFetch<Assignment>('/homework', { method: 'POST', body: JSON.stringify(result.data) });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not assign the homework. Please try again.');
      setSaving(false);
      return;
    }

    // The homework now exists, whatever happens with the gradebook link: show
    // it and close, so a second "Assign" can't create a duplicate.
    let linkedAssessmentId: string | null = null;
    let linkError: string | null = null;
    if (countTowardGrade) {
      try {
        const link = await apiFetch<{ id: string }>(`/homework/${created.id}/link-to-gradebook`, {
          method: 'POST',
          body: JSON.stringify({
            name: assessmentName.trim() || created.title,
            subjectId: subjectId || undefined,
            classId,
            termId: inferTermId(dueDate, terms),
            maxMarks: Number(assessmentMaxMarks || maxScore),
          }),
        });
        linkedAssessmentId = link.id;
      } catch (err) {
        linkError = err instanceof Error ? err.message : 'unknown error';
      }
    }
    setAssignments((prev) => [...prev, { ...created, linkedAssessmentId }].sort((a, b) => a.due_date.localeCompare(b.due_date)));
    setShowForm(false);
    setSaving(false);
    if (linkError) {
      toast.error(`Homework assigned, but it couldn’t be added to the gradebook (${linkError}). Use “Link to gradebook” on it to try again.`);
    } else {
      toast.success(linkedAssessmentId ? 'Homework assigned and added to the gradebook' : 'Homework assigned');
    }
    router.refresh();
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleDelete(id: string) {
    if (!(await confirm({ title: 'Delete this homework assignment?', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try {
      await apiFetch(`/homework/${id}`, { method: 'DELETE' });
      setAssignments((prev) => prev.filter((a) => a.id !== id));
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the homework');
    }
  }

  async function handleUnlink(id: string) {
    if (!(await confirm({ title: 'Unlink from the gradebook?', body: 'The assessment and its existing grades stay in the gradebook, but future homework grades won’t update it.', confirmLabel: 'Unlink' }))) return;
    try {
      await apiFetch(`/homework/${id}/link-to-gradebook`, { method: 'DELETE' });
      setAssignments((prev) => prev.map((a) => a.id === id ? { ...a, linkedAssessmentId: null } : a));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not unlink from the gradebook');
    }
  }

  function handleLinked(id: string, assessmentId: string) {
    setAssignments((prev) => prev.map((a) => a.id === id ? { ...a, linkedAssessmentId: assessmentId } : a));
  }

  const today = new Date().toDateString();
  const upcoming = assignments.filter((a) => new Date(a.due_date) >= new Date(today));
  const past = assignments.filter((a) => new Date(a.due_date) < new Date(today));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">{assignments.length} assignment{assignments.length !== 1 ? 's' : ''}</p>
        <Button onClick={openForm}>Assign homework</Button>
      </div>

      {assignments.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-600 text-sm">
          No homework assigned yet.
        </div>
      )}

      {upcoming.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">Upcoming and active</h2>
          <AssignmentList items={upcoming} subjects={subjects} classes={classes} terms={terms} onDelete={handleDelete} onUnlink={handleUnlink} onLinked={handleLinked} />
        </section>
      )}

      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">Past</h2>
          <AssignmentList items={past} subjects={subjects} classes={classes} terms={terms} onDelete={handleDelete} onUnlink={handleUnlink} onLinked={handleLinked} />
        </section>
      )}

      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) setShowForm(false); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            className="w-full max-w-md rounded-xl bg-white shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h2 id={dialogTitleId} className="text-lg font-semibold">Assign homework</h2>
            <p className="text-sm text-slate-600">Physical homework: describe what students should do on paper. No file upload needed.</p>
            <form onSubmit={handleCreate} noValidate className="space-y-4">
              <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
              <Field id={IDS.title} label={LABELS.title} error={errors.title} required>
                {/* eslint-disable-next-line jsx-a11y/no-autofocus -- first field of a dialog the user just opened */}
                {(p) => <input {...p} autoFocus placeholder="e.g. Workbook pg 24–26" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} className={inputClass} />}
              </Field>
              <Field id={IDS.description} label={`${LABELS.description} (optional)`} error={errors.description}>
                {(p) => <textarea {...p} rows={2} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="Any extra details for students…" className={`${inputClass} resize-y`} />}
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
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field id={IDS.dueDate} label={LABELS.dueDate} error={errors.dueDate} required>
                  {(p) => <input {...p} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputClass} />}
                </Field>
                <Field id={IDS.maxScore} label={countTowardGrade ? LABELS.maxScore : `${LABELS.maxScore} (optional)`} error={errors.maxScore} required={countTowardGrade}>
                  {(p) => <input {...p} type="number" inputMode="decimal" min="1" step="any" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} placeholder="e.g. 10" className={inputClass} />}
                </Field>
              </div>

              <label className="flex items-center gap-2 min-h-10 text-sm font-medium text-slate-800">
                <input type="checkbox" checked={countTowardGrade}
                  onChange={(e) => setCountTowardGrade(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 accent-slate-900" />
                Count toward term grade
              </label>

              {countTowardGrade && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <Field id="hw-asmt-name" label="Assessment name (optional)" hint="Leave blank to use the homework title.">
                    {(p) => <input {...p} value={assessmentName} onChange={(e) => setAssessmentName(e.target.value)} placeholder={title} className={inputClass} />}
                  </Field>
                  <Field id={IDS.assessmentMaxMarks} label={`${LABELS.assessmentMaxMarks} (optional)`} hint="Leave blank to use the max score above." error={errors.assessmentMaxMarks}>
                    {(p) => <input {...p} type="number" inputMode="numeric" min="1" step="1" value={assessmentMaxMarks} onChange={(e) => setAssessmentMaxMarks(e.target.value)} placeholder={maxScore} className={inputClass} />}
                  </Field>
                  <p className="text-sm text-slate-600">The term comes from the due date; the class and subject from above.</p>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setShowForm(false)} disabled={saving}>Cancel</Button>
                <Button type="submit" loading={saving} loadingText="Saving…">Assign</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function AssignmentList({
  items, subjects, classes, terms, onDelete, onUnlink, onLinked,
}: {
  items: Assignment[];
  subjects: SubjectOption[];
  classes: ClassOption[];
  terms: TermOption[];
  onDelete: (id: string) => void;
  onUnlink: (id: string) => void;
  onLinked: (id: string, assessmentId: string) => void;
}) {
  const [linkingId, setLinkingId] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      {items.map((a) => (
        <Fragment key={a.id}>
          <div className="flex items-start justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-slate-800 text-sm">{a.title}</span>
                {a.subject && (
                  <span className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{a.subject.name}</span>
                )}
                {a.linkedAssessmentId && (
                  <span className="text-xs bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded font-medium">Counts toward grade</span>
                )}
              </div>
              {a.description && <p className="text-xs text-slate-500 truncate">{a.description}</p>}
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{a.class?.name}</span>
                <span>·</span>
                <span className={isOverdue(a.due_date) ? 'text-red-500 font-medium' : ''}>
                  Due {new Date(a.due_date).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}
                </span>
              </div>
            </div>
            <div className="ml-3 shrink-0 flex items-center gap-3">
              <Link href={`/teacher/homework/${a.id}`} className="text-xs text-slate-500 hover:text-slate-800">
                Grade submissions
              </Link>
              {a.linkedAssessmentId ? (
                <button onClick={() => onUnlink(a.id)} className="text-xs text-violet-600 hover:text-violet-800">Unlink</button>
              ) : (
                <button onClick={() => setLinkingId(linkingId === a.id ? null : a.id)} className="text-xs text-violet-600 hover:text-violet-800">
                  Link to gradebook
                </button>
              )}
              <button onClick={() => onDelete(a.id)} className="text-xs text-red-400 hover:text-red-600">Delete</button>
            </div>
          </div>
          {linkingId === a.id && (
            <RetrofitLinkForm
              homework={a} subjects={subjects} classes={classes} terms={terms}
              onDone={(assessmentId) => { onLinked(a.id, assessmentId); setLinkingId(null); }}
              onCancel={() => setLinkingId(null)}
            />
          )}
        </Fragment>
      ))}
    </div>
  );
}

function RetrofitLinkForm({
  homework, subjects, classes, terms, onDone, onCancel,
}: {
  homework: Assignment;
  subjects: SubjectOption[];
  classes: ClassOption[];
  terms: TermOption[];
  onDone: (assessmentId: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(homework.title);
  const [subjectId, setSubjectId] = useState(homework.subject_id ?? '');
  const [classId, setClassId] = useState(homework.class_id);
  const [termId, setTermId] = useState(inferTermId(homework.due_date, terms));
  const [maxMarks, setMaxMarks] = useState(homework.max_score ? String(homework.max_score) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  useEscapeKey(preview !== null, () => setPreview(null));

  async function submit(confirmed: boolean) {
    if (!homework.max_score) {
      setError('Set a max score on this homework (via "Grade submissions") before linking it.');
      return;
    }
    // Was "Fill in all fields." with no hint which.
    const missing = [
      !name.trim() && 'an assessment name',
      !maxMarks.trim() && 'max marks',
      !subjectId && 'a subject',
      !termId && 'a term',
      !classId && 'a class',
    ].filter(Boolean) as string[];
    if (missing.length) {
      setError(`Add ${missing.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`);
      return;
    }
    const mm = Number(maxMarks);
    if (!Number.isInteger(mm) || mm < 1 || mm > 1000) {
      setError('Max marks must be a whole number from 1 to 1,000.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<LinkPreview | { id: string }>(`/homework/${homework.id}/link-to-gradebook`, {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), subjectId, classId, termId, maxMarks: mm, confirmed: confirmed || undefined }),
      });
      if ('preview' in res && res.preview) {
        setPreview(res);
      } else {
        onDone((res as { id: string }).id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Link failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 space-y-3">
      <p className="text-sm font-medium text-slate-700">Link to gradebook</p>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="homework-f1" className="block text-xs font-medium text-slate-500">Assessment name</label>
          <input id="homework-f1" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label htmlFor="homework-f2" className="block text-xs font-medium text-slate-500">Max marks</label>
          <input id="homework-f2" type="number" min="1" step="1" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label htmlFor="homework-f3" className="block text-xs font-medium text-slate-500">Subject</label>
          <select id="homework-f3" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            <option value="">Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="homework-f4" className="block text-xs font-medium text-slate-500">Term</label>
          <select id="homework-f4" value={termId} onChange={(e) => setTermId(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div className="col-span-2">
          <label htmlFor="homework-f5" className="block text-xs font-medium text-slate-500">Class</label>
          <select id="homework-f5" value={classId} onChange={(e) => setClassId(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white">Cancel</button>
        <button onClick={() => submit(false)} disabled={saving} className="rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50">
          {saving ? 'Linking…' : 'Link'}
        </button>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4" onClick={() => setPreview(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="rollup-title"
            className="w-full max-w-md rounded-xl bg-white shadow-xl p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 id="rollup-title" className="text-lg font-semibold">
              {preview.kind === 'recompute' ? 'Recompute existing grades?' : 'Create gradebook entries?'}
            </h3>
            <p className="text-sm text-slate-600">
              {preview.kind === 'recompute'
                ? `Changing the max marks will recompute existing gradebook entries. This will affect ${preview.gradedCount} student${preview.gradedCount === 1 ? '' : 's'}.`
                : `This will create gradebook entries for the ${preview.gradedCount} student${preview.gradedCount === 1 ? '' : 's'} who have been graded. ${preview.ungradedCount} student${preview.ungradedCount === 1 ? '' : 's'} without grades won't get an entry until graded.`}
            </p>
            {preview.sampleGrades.length > 0 && (
              <ul className="text-sm text-slate-700 space-y-0.5 max-h-40 overflow-y-auto">
                {preview.sampleGrades.map((g, i) => (
                  <li key={i}>{g.studentName}: {g.normalizedScore}/{maxMarks}</li>
                ))}
                {preview.gradedCount > preview.sampleGrades.length && (
                  <li className="text-slate-500">and {preview.gradedCount - preview.sampleGrades.length} more…</li>
                )}
              </ul>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setPreview(null)} className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Cancel
              </button>
              <button
                onClick={() => { setPreview(null); submit(true); }}
                className="rounded-md bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
