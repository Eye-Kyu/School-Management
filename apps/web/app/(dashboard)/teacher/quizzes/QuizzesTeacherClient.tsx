'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { getCurrentUserRow } from '@/lib/supabase/currentUser';
import { apiFetch } from '@/lib/api';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

const LABELS = { title: 'Title', classId: 'Class', subjectId: 'Subject', termId: 'Term', timeLimit: 'Time limit', assessmentMaxMarks: 'Max marks for assessment' };
const IDS = { title: 'quiz-title', classId: 'quiz-class', subjectId: 'quiz-subject', termId: 'quiz-term', timeLimit: 'quiz-time', assessmentMaxMarks: 'quiz-asmt-max' };
const isWhole = (v: string, min: number, max: number) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max;

type Quiz = {
  id: string; title: string; is_published: boolean; time_limit_mins: number | null;
  closes_at: string | null; class_id: string; subject_id: string | null;
  linkedAssessmentId: string | null;
  class: { name: string } | null; subject: { name: string } | null;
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

// No due_at/available_from exists on quizzes — falls back to closes_at, then
// created_at (handled by the caller passing the right date in).
function inferTermId(dateStr: string | null, terms: TermOption[]): string {
  if (dateStr) {
    const d = new Date(dateStr);
    const match = terms.find((t) => d >= new Date(t.start_date) && d <= new Date(t.end_date));
    if (match) return match.id;
  }
  return terms.find((t) => t.is_current)?.id ?? terms[0]?.id ?? '';
}

export default function QuizzesTeacherClient({
  quizzes: initial, classes, subjects, terms,
}: {
  quizzes: Quiz[];
  classes: ClassOption[];
  subjects: SubjectOption[];
  terms: TermOption[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [quizzes, setQuizzes] = useState(initial);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [termId, setTermId] = useState(terms.find((t) => t.is_current)?.id ?? '');
  const [timeLimit, setTimeLimit] = useState('');
  const [countTowardGrade, setCountTowardGrade] = useState(false);
  const [assessmentName, setAssessmentName] = useState('');
  const [assessmentMaxMarks, setAssessmentMaxMarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [linkingId, setLinkingId] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs: FieldErrors = {};
    if (!title.trim()) errs.title = 'Enter a title for the quiz';
    if (!classId) errs.classId = 'Choose a class';
    if (timeLimit.trim() && !isWhole(timeLimit.trim(), 1, 600)) errs.timeLimit = 'Enter whole minutes from 1 to 600, or leave it blank';
    if (countTowardGrade) {
      if (!assessmentMaxMarks.trim()) errs.assessmentMaxMarks = 'Set max marks to count this toward the term grade';
      else if (!isWhole(assessmentMaxMarks.trim(), 1, 1000)) errs.assessmentMaxMarks = 'Enter a whole number from 1 to 1,000';
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    const userRow = await getCurrentUserRow('id, school_id');
    const { data, error: dbError } = await supabase.from('quizzes').insert({
      school_id: userRow?.school_id,
      class_id: classId,
      subject_id: subjectId || null,
      term_id: termId || null,
      created_by_id: userRow?.id,
      title: title.trim(),
      time_limit_mins: timeLimit.trim() ? Number(timeLimit) : null,
    }).select('id, title, is_published, time_limit_mins, closes_at, class_id, subject_id, class:classes(name), subject:subjects(name)').single();

    if (dbError || !data) {
      setServerError(`Could not create the quiz${dbError?.message ? `: ${dbError.message}` : '. Please try again.'}`);
      setSaving(false);
      return;
    }

    let linkedAssessmentId: string | null = null;
    if (countTowardGrade) {
      try {
        const link = await apiFetch<{ id: string }>(`/quizzes/${data.id}/link-to-gradebook`, {
          method: 'POST',
          body: JSON.stringify({
            name: assessmentName.trim() || title.trim(),
            subjectId: subjectId || undefined,
            classId,
            termId: termId || inferTermId(null, terms),
            maxMarks: Number(assessmentMaxMarks),
          }),
        });
        linkedAssessmentId = link.id;
      } catch (err) {
        // Was set on the form and then hidden by closing it. The toast
        // survives the move to the question builder.
        toast.error(`Quiz created, but it couldn’t be added to the gradebook (${err instanceof Error ? err.message : 'unknown error'}). Use “Link to gradebook” on the quiz list to try again.`);
      }
    }
    setQuizzes((p) => [{ ...data, linkedAssessmentId } as unknown as Quiz, ...p]);
    setShowForm(false);
    setSaving(false);
    setTitle(''); setClassId(''); setSubjectId(''); setTimeLimit('');
    setCountTowardGrade(false); setAssessmentName(''); setAssessmentMaxMarks('');
    // The button says "Create & add questions", so go and add them.
    router.push(`/teacher/quizzes/${data.id}`);
  }

  async function togglePublish(id: string, current: boolean) {
    setPublishingId(id);
    const { error: dbError } = await supabase.from('quizzes').update({ is_published: !current }).eq('id', id);
    setPublishingId(null);
    // Was ignored: the label flipped even when the update was refused.
    if (dbError) {
      toast.error(`Could not ${current ? 'unpublish' : 'publish'} the quiz: ${dbError.message}`);
      return;
    }
    setQuizzes((p) => p.map((q) => q.id === id ? { ...q, is_published: !current } : q));
    toast.success(current ? 'Quiz moved back to draft' : 'Quiz published: students can now take it');
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleUnlink(id: string) {
    if (!(await confirm({ title: 'Unlink from the gradebook?', body: 'The assessment and its existing grades stay in the gradebook, but future quiz submissions won’t update it.', confirmLabel: 'Unlink' }))) return;
    try {
      await apiFetch(`/quizzes/${id}/link-to-gradebook`, { method: 'DELETE' });
      setQuizzes((p) => p.map((q) => q.id === id ? { ...q, linkedAssessmentId: null } : q));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not unlink from the gradebook');
    }
  }

  function handleLinked(id: string, assessmentId: string) {
    setQuizzes((p) => p.map((q) => q.id === id ? { ...q, linkedAssessmentId: assessmentId } : q));
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          variant={showForm ? 'secondary' : 'primary'}
          aria-expanded={showForm}
          onClick={() => { setShowForm((v) => !v); setErrors({}); setServerError(null); }}
        >
          {showForm ? 'Cancel' : 'New quiz'}
        </Button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-semibold text-slate-800">New quiz</h2>
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Field id={IDS.title} label={LABELS.title} error={errors.title} required>
                {(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={inputClass} />}
              </Field>
            </div>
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
            <Field id={IDS.timeLimit} label={`${LABELS.timeLimit} in minutes (optional)`} hint="Leave blank for no limit." error={errors.timeLimit}>
              {(p) => <input {...p} type="number" inputMode="numeric" min="1" max="600" step="1" value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} className={inputClass} />}
            </Field>
          </div>

          <label className="flex items-center gap-2 min-h-10 text-sm font-medium text-slate-800">
            <input type="checkbox" checked={countTowardGrade}
              onChange={(e) => setCountTowardGrade(e.target.checked)}
              className="h-5 w-5 rounded border-slate-300 accent-slate-900" />
            Count toward term grade
          </label>

          {countTowardGrade && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <Field id="quiz-asmt-name" label="Assessment name (optional)" hint="Leave blank to use the quiz title.">
                {(p) => <input {...p} value={assessmentName} onChange={(e) => setAssessmentName(e.target.value)} placeholder={title} className={inputClass} />}
              </Field>
              <Field id={IDS.assessmentMaxMarks} label={LABELS.assessmentMaxMarks} error={errors.assessmentMaxMarks} required>
                {(p) => <input {...p} type="number" inputMode="numeric" min="1" step="1" value={assessmentMaxMarks} onChange={(e) => setAssessmentMaxMarks(e.target.value)} className={inputClass} />}
              </Field>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowForm(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={saving} loadingText="Creating…">Create &amp; add questions</Button>
          </div>
        </form>
      )}

      {quizzes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          No quizzes yet. Create one above.
        </div>
      ) : (
        <div className="space-y-2">
          {quizzes.map((q) => (
            <Fragment key={q.id}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-white border border-slate-200 rounded-xl px-5 py-3">
                <div className="flex-1 min-w-[12rem]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium text-slate-800 truncate">{q.title}</p>
                    {q.linkedAssessmentId && (
                      <span className="text-xs bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded font-medium">Counts toward grade</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {(q.class as any)?.name ?? '—'}
                    {(q.subject as any)?.name ? ` · ${(q.subject as any).name}` : ''}
                    {q.time_limit_mins ? ` · ${q.time_limit_mins} min` : ''}
                  </p>
                </div>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                  q.is_published ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                }`}>
                  {q.is_published ? 'Published' : 'Draft'}
                </span>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/teacher/quizzes/${q.id}`}
                    className="min-h-9 inline-flex items-center text-xs border border-slate-300 px-3 rounded-lg hover:bg-slate-50 text-slate-700">
                    Edit questions
                  </Link>
                  <button onClick={() => togglePublish(q.id, q.is_published)}
                    disabled={publishingId === q.id}
                    aria-busy={publishingId === q.id || undefined}
                    aria-label={`${q.is_published ? 'Unpublish' : 'Publish'} ${q.title}`}
                    className={`min-h-9 text-xs px-3 rounded-lg font-medium transition-colors disabled:opacity-50 ${
                      q.is_published
                        ? 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}>
                    {publishingId === q.id ? 'Saving…' : q.is_published ? 'Unpublish' : 'Publish'}
                  </button>
                  {q.linkedAssessmentId ? (
                    <button onClick={() => handleUnlink(q.id)} className="min-h-9 text-xs border border-slate-300 px-3 rounded-lg hover:bg-slate-50 text-violet-700">
                      Unlink
                    </button>
                  ) : (
                    <button onClick={() => setLinkingId(linkingId === q.id ? null : q.id)} aria-expanded={linkingId === q.id} className="min-h-9 text-xs border border-slate-300 px-3 rounded-lg hover:bg-slate-50 text-violet-700">
                      Link to gradebook
                    </button>
                  )}
                </div>
              </div>
              {linkingId === q.id && (
                <RetrofitLinkForm
                  quiz={q} subjects={subjects} classes={classes} terms={terms}
                  onDone={(assessmentId) => { handleLinked(q.id, assessmentId); setLinkingId(null); }}
                  onCancel={() => setLinkingId(null)}
                />
              )}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

function RetrofitLinkForm({
  quiz, subjects, classes, terms, onDone, onCancel,
}: {
  quiz: Quiz;
  subjects: SubjectOption[];
  classes: ClassOption[];
  terms: TermOption[];
  onDone: (assessmentId: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(quiz.title);
  const [subjectId, setSubjectId] = useState(quiz.subject_id ?? '');
  const [classId, setClassId] = useState(quiz.class_id);
  const [termId, setTermId] = useState(inferTermId(quiz.closes_at, terms));
  const [maxMarks, setMaxMarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  useEscapeKey(preview !== null, () => setPreview(null));

  async function submit(confirmed: boolean) {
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
      const res = await apiFetch<LinkPreview | { id: string }>(`/quizzes/${quiz.id}/link-to-gradebook`, {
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
          <label htmlFor="quizzes-f1" className="block text-xs font-medium text-slate-500">Assessment name</label>
          <input id="quizzes-f1" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label htmlFor="quizzes-f2" className="block text-xs font-medium text-slate-500">Max marks</label>
          <input id="quizzes-f2" type="number" min="1" step="1" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label htmlFor="quizzes-f3" className="block text-xs font-medium text-slate-500">Subject</label>
          <select id="quizzes-f3" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            <option value="">Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="quizzes-f4" className="block text-xs font-medium text-slate-500">Term</label>
          <select id="quizzes-f4" value={termId} onChange={(e) => setTermId(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div className="col-span-2">
          <label htmlFor="quizzes-f5" className="block text-xs font-medium text-slate-500">Class</label>
          <select id="quizzes-f5" value={classId} onChange={(e) => setClassId(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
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
          <div role="dialog" aria-modal="true" aria-labelledby="quiz-rollup-title"
            className="w-full max-w-md rounded-xl bg-white shadow-xl p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 id="quiz-rollup-title" className="text-lg font-semibold">
              {preview.kind === 'recompute' ? 'Recompute existing grades?' : 'Create gradebook entries?'}
            </h3>
            <p className="text-sm text-slate-600">
              {preview.kind === 'recompute'
                ? `Changing the max marks will recompute existing gradebook entries. This will affect ${preview.gradedCount} student${preview.gradedCount === 1 ? '' : 's'}.`
                : `This will create gradebook entries for the ${preview.gradedCount} student${preview.gradedCount === 1 ? '' : 's'} who have submitted. ${preview.ungradedCount} student${preview.ungradedCount === 1 ? '' : 's'} without a submission won't get an entry until they submit.`}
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
