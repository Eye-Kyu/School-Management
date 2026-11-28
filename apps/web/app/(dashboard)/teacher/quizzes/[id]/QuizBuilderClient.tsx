'use client';

import { Fragment, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getCurrentUserRow } from '@/lib/supabase/currentUser';
import { useModuleAccess } from '@/lib/hooks/useModuleAccess';
import AiQuizGenerator from './AiQuizGenerator';
import { TableScroll } from '@/components/ui/TableScroll';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

type Option = { id: string; text: string };
type Question = {
  id: string; position: number; kind: 'MCQ' | 'SHORT_ANSWER';
  body: string; options: Option[] | null; correct_option_id: string | null; points: number;
};
type Attempt = {
  id: string; student_id: string; submitted_at: string;
  score: number | null; max_score: number | null; tab_blur_count: number;
  answers?: Record<string, string> | null;
  student: { user: { full_name: string } };
};

function uid() { return Math.random().toString(36).slice(2, 9); }
const blankOptions = () => [{ id: uid(), text: '' }, { id: uid(), text: '' }, { id: uid(), text: '' }, { id: uid(), text: '' }];
const nameOf = (a: Attempt) => a.student?.user?.full_name ?? 'Student';

/** Multiple-choice marks for an attempt, from its answers and the answer key. */
function mcqScore(attempt: Attempt, questions: Question[], keys: Record<string, string>) {
  return questions
    .filter((q) => q.kind === 'MCQ' && keys[q.id])
    .reduce((sum, q) => sum + (attempt.answers?.[q.id] === keys[q.id] ? Number(q.points) : 0), 0);
}

function ShortAnswerReview({
  attempts, questions, saQuestions, keys, onScoreUpdate,
}: {
  attempts: Attempt[];
  questions: Question[];
  saQuestions: Question[];
  keys: Record<string, string> | null;
  onScoreUpdate: (attemptId: string, newScore: number) => void;
}) {
  const supabase = createClient();
  const toast = useToast();
  const [scores, setScores] = useState<Record<string, Record<string, string>>>({});
  const [errors, setErrors] = useState<Record<string, Record<string, string>>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});

  const submitted = attempts.filter((a) => a.submitted_at);

  async function finalise(attempt: Attempt) {
    const key = attempt.id;
    if (!keys) return;
    const errs: Record<string, string> = {};
    let saTotal = 0;
    for (const q of saQuestions) {
      const raw = (scores[key]?.[q.id] ?? '').trim();
      if (raw === '') { errs[q.id] = 'Enter a mark (0 if wrong)'; continue; }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > Number(q.points)) errs[q.id] = `Between 0 and ${q.points}`;
      else saTotal += n;
    }
    setErrors((p) => ({ ...p, [key]: errs }));
    if (Object.keys(errs).length) return;

    // Was: current score + short-answer marks, so pressing it twice (or after
    // a reload) counted the short answers again. Now: multiple-choice marks
    // recomputed from the answer key, plus the marks entered here.
    const newScore = mcqScore(attempt, questions, keys) + saTotal;
    setSaving((p) => ({ ...p, [key]: true }));
    const { error } = await supabase.from('quiz_attempts').update({ score: newScore }).eq('id', attempt.id);
    if (error) {
      setSaving((p) => ({ ...p, [key]: false }));
      toast.error(`Could not save ${nameOf(attempt)}’s score: ${error.message}`);
      return;
    }
    // Bucket 1, PR 2b: re-cascades the now-final score if this quiz is
    // linked, so the gradebook doesn't keep the MCQ-only score. No-op if not linked.
    const { error: rpcError } = await supabase.rpc('record_quiz_grade', { p_quiz_attempt_id: attempt.id });
    onScoreUpdate(attempt.id, newScore);
    setSaving((p) => ({ ...p, [key]: false }));
    if (rpcError) toast.error(`Score saved, but the gradebook wasn’t updated: ${rpcError.message}`);
    else toast.success(`${nameOf(attempt)}: ${newScore} / ${attempt.max_score ?? '?'}`);
  }

  return (
    <section aria-labelledby="sa-review" className="space-y-3">
      <h2 id="sa-review" className="text-sm font-semibold text-slate-700">
        Short-answer marking ({submitted.length} submission{submitted.length === 1 ? '' : 's'})
      </h2>
      {keys === null && <p className="text-sm text-slate-600">Loading the answer key…</p>}
      {submitted.map((attempt) => {
        const key = attempt.id;
        return (
          <div key={key} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-slate-800">{nameOf(attempt)}</p>
              <Button variant="success" size="sm" onClick={() => finalise(attempt)} loading={saving[key]} loadingText="Saving…" disabled={keys === null}>
                Save final score
              </Button>
            </div>
            {saQuestions.map((q) => {
              const answer = attempt.answers?.[q.id];
              const err = errors[key]?.[q.id];
              const inputId = `sa-${key}-${q.id}`;
              return (
                <div key={q.id} className="space-y-2">
                  <p className="text-sm font-medium text-slate-800">{q.body} <span className="text-xs text-slate-500">({q.points} mark{q.points !== 1 ? 's' : ''})</span></p>
                  <div className="bg-slate-50 rounded-lg px-4 py-2 text-base sm:text-sm text-slate-700 whitespace-pre-wrap">
                    {answer ? answer : <span className="text-slate-500 italic">No answer</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor={inputId} className="text-sm text-slate-700">Mark</label>
                    <input
                      id={inputId}
                      type="number" inputMode="decimal" min={0} max={q.points} step={0.5}
                      value={scores[key]?.[q.id] ?? ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        setScores((p) => ({ ...p, [key]: { ...(p[key] ?? {}), [q.id]: v } }));
                        setErrors((p) => ({ ...p, [key]: { ...(p[key] ?? {}), [q.id]: '' } }));
                      }}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `${inputId}-err` : undefined}
                      className="w-20 min-h-9 rounded-lg border border-slate-300 px-2 text-base sm:text-sm text-center aria-[invalid=true]:border-rose-500"
                    />
                    <span className="text-sm text-slate-600">/ {q.points}</span>
                    {err && <span id={`${inputId}-err`} className="text-sm text-rose-700">{err}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}

const Q_LABELS = { body: 'Question', options: 'Options', correct: 'Correct answer', points: 'Points' };
const Q_IDS = { body: 'q-body', options: 'q-option-0', correct: 'q-correct-0', points: 'q-points' };

export default function QuizBuilderClient({
  quiz, initialQuestions, attempts: initialAttempts,
}: {
  quiz: { id: string; is_published: boolean };
  initialQuestions: Question[];
  attempts: Attempt[];
}) {
  const supabase = createClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { isModuleEnabled } = useModuleAccess();
  const [questions, setQuestions] = useState<Question[]>(initialQuestions);
  const [attempts, setAttempts] = useState<Attempt[]>(initialAttempts);
  const [resetOpen, setResetOpen] = useState<string | null>(null);
  const [resetReason, setResetReason] = useState<Record<string, string>>({});
  const [resetting, setResetting] = useState<Record<string, boolean>>({});
  const [resetError, setResetError] = useState<Record<string, string>>({});

  // The answer key isn't readable through the table (SA-31); staff get it
  // from quiz_answer_keys(). Used to show correct answers again after a
  // reload and to recompute multiple-choice marks when finalising.
  const [keys, setKeys] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    supabase.rpc('quiz_answer_keys', { p_quiz_id: quiz.id }).then(({ data, error }) => {
      if (error) { toast.error(`Could not load the answer key: ${error.message}`); setKeys({}); return; }
      setKeys(Object.fromEntries(((data ?? []) as { question_id: string; correct_option_id: string | null }[])
        .filter((r) => r.correct_option_id).map((r) => [r.question_id, r.correct_option_id as string])));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.id]);
  const correctOf = (q: Question) => q.correct_option_id ?? keys?.[q.id] ?? null;

  async function resetAttempt(attempt: Attempt) {
    const reason = (resetReason[attempt.id] ?? '').trim();
    if (reason.length < 10) {
      setResetError((p) => ({ ...p, [attempt.id]: `Give a reason of at least 10 characters (${10 - reason.length} to go).` }));
      document.getElementById(`reset-reason-${attempt.id}`)?.focus();
      return;
    }
    setResetting((p) => ({ ...p, [attempt.id]: true }));
    setResetError((p) => ({ ...p, [attempt.id]: '' }));

    const userRow = await getCurrentUserRow('id, school_id');
    const { data: deleted, error } = await supabase.from('quiz_attempts').delete()
      .eq('id', attempt.id).select('id');

    if (error) {
      setResetError((p) => ({ ...p, [attempt.id]: error.message }));
      setResetting((p) => ({ ...p, [attempt.id]: false }));
      return;
    }
    if (!deleted || deleted.length === 0) {
      setResetError((p) => ({ ...p, [attempt.id]: "You don't have permission to reset this attempt." }));
      setResetting((p) => ({ ...p, [attempt.id]: false }));
      return;
    }

    await supabase.from('audit_logs').insert({
      id: crypto.randomUUID(),
      school_id: userRow?.school_id,
      user_id: userRow?.id,
      action: 'quiz.reset',
      entity_type: 'quiz_attempt',
      entity_id: attempt.id,
      metadata: { student_id: attempt.student_id, reason, teacher_id: userRow?.id },
    });

    setAttempts((prev) => prev.filter((a) => a.id !== attempt.id));
    setResetOpen(null);
    setResetReason((p) => ({ ...p, [attempt.id]: '' }));
    setResetting((p) => ({ ...p, [attempt.id]: false }));
    toast.success(`${nameOf(attempt)} can take the quiz again`);
  }

  const [adding, setAdding] = useState<'MCQ' | 'SHORT_ANSWER' | null>(null);
  const [body, setBody] = useState('');
  const [points, setPoints] = useState('1');
  const [options, setOptions] = useState<Option[]>(blankOptions);
  const [correctId, setCorrectId] = useState('');
  const [saving, setSaving] = useState(false);
  const [qErrors, setQErrors] = useState<FieldErrors>({});
  const [qServerError, setQServerError] = useState<string | null>(null);

  function startAdding(kind: 'MCQ' | 'SHORT_ANSWER') {
    setAdding(kind); setBody(''); setPoints('1'); setCorrectId(''); setOptions(blankOptions());
    setQErrors({}); setQServerError(null);
  }

  async function saveQuestion(e: React.FormEvent) {
    e.preventDefault();
    setQServerError(null);
    const isMCQ = adding === 'MCQ';
    const validOptions = isMCQ ? options.filter((o) => o.text.trim()).map((o) => ({ ...o, text: o.text.trim() })) : null;
    const pts = Number(points);
    const errs: FieldErrors = {};
    if (!body.trim()) errs.body = 'Write the question';
    if (isMCQ) {
      if ((validOptions?.length ?? 0) < 2) errs.options = 'Give at least two options';
      // Was allowed: an MCQ with no correct answer, which can never score.
      if (!correctId) errs.correct = 'Tick the correct option';
      else if (!validOptions?.some((o) => o.id === correctId)) errs.correct = 'The ticked option is empty';
    }
    if (!Number.isFinite(pts) || pts <= 0 || pts > 100) errs.points = 'Enter points above 0 and up to 100';
    setQErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    const userRow = await getCurrentUserRow('school_id');
    const { data, error } = await supabase.from('quiz_questions').insert({
      quiz_id: quiz.id,
      school_id: userRow?.school_id,
      position: questions.length,
      kind: adding,
      body: body.trim(),
      options: validOptions ?? null,
      correct_option_id: isMCQ ? correctId : null,
      points: pts,
      // SA-31: correct_option_id can be written but not selected back; keep it from the payload.
    }).select('id, position, kind, body, options, points').single();
    setSaving(false);

    // Was unchecked: a refused insert left the form as it was, with no word.
    if (error || !data) {
      setQServerError(`Could not add the question${error?.message ? `: ${error.message}` : '. Please try again.'}`);
      return;
    }
    setQuestions((p) => [...p, { ...(data as Omit<Question, 'correct_option_id'>), correct_option_id: isMCQ ? correctId : null }]);
    setAdding(null);
    toast.success(`Question ${questions.length + 1} added`);
  }

  async function deleteQuestion(q: Question, i: number) {
    const taken = attempts.some((a) => a.submitted_at);
    if (!(await confirm({
      title: `Delete question ${i + 1}?`,
      body: taken ? 'Students have already taken this quiz. Their saved scores won’t change, but the question disappears from results.' : q.body,
      confirmLabel: 'Delete',
      tone: 'danger',
    }))) return;
    const { error } = await supabase.from('quiz_questions').delete().eq('id', q.id);
    // Was unchecked: the question vanished from the screen even when the delete was refused.
    if (error) { toast.error(`Could not delete the question: ${error.message}`); return; }
    setQuestions((p) => p.filter((x) => x.id !== q.id));
  }

  // Save AI-generated questions in bulk
  async function handleAiQuestions(generated: { body: string; kind: 'MCQ' | 'SHORT_ANSWER'; options?: { id: string; text: string }[]; correct_option_id?: string | null; points: number }[]) {
    const userRow = await getCurrentUserRow('school_id');
    let failed = 0;
    for (let i = 0; i < generated.length; i++) {
      const q = generated[i]!;
      const { data, error } = await supabase.from('quiz_questions').insert({
        quiz_id: quiz.id,
        school_id: userRow?.school_id,
        position: questions.length + i,
        kind: q.kind,
        body: q.body,
        options: q.kind === 'MCQ' && q.options ? q.options : null,
        correct_option_id: q.kind === 'MCQ' ? (q.correct_option_id ?? null) : null,
        points: q.points ?? 1,
      }).select('id, position, kind, body, options, points').single(); // SA-31: key not selectable
      if (error || !data) { failed++; continue; }
      setQuestions((p) => [...p, { ...(data as Omit<Question, 'correct_option_id'>), correct_option_id: q.kind === 'MCQ' ? (q.correct_option_id ?? null) : null }]);
    }
    const added = generated.length - failed;
    if (failed) toast.error(`${added} of ${generated.length} questions added; ${failed} could not be saved.`);
    else toast.success(`${added} question${added === 1 ? '' : 's'} added`);
  }

  const saQuestions = questions.filter((q) => q.kind === 'SHORT_ANSWER');
  const totalPoints = questions.reduce((s, q) => s + Number(q.points), 0);

  return (
    <div className="space-y-6">
      {/* Questions list */}
      <section aria-label="Questions" className="space-y-3">
        {questions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No questions yet. Add multiple-choice or short-answer questions below.
          </div>
        ) : (
          <p className="text-sm text-slate-600">{questions.length} question{questions.length === 1 ? '' : 's'} · {totalPoints} point{totalPoints === 1 ? '' : 's'} in total</p>
        )}
        {questions.map((q, i) => (
          <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="flex gap-2 items-start min-w-0">
                <span className="shrink-0 w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold flex items-center justify-center mt-0.5">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 whitespace-pre-wrap">{q.body}</p>
                  <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${q.kind === 'MCQ' ? 'bg-blue-100 text-blue-800' : 'bg-violet-100 text-violet-800'}`}>
                    {q.kind === 'MCQ' ? 'Multiple choice' : 'Short answer'} · {q.points} pt{q.points !== 1 ? 's' : ''}
                  </span>
                </div>
              </div>
              <button onClick={() => deleteQuestion(q, i)} aria-label={`Delete question ${i + 1}`} className="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors shrink-0"><Icon name="x" /></button>
            </div>
            {q.kind === 'MCQ' && q.options && (
              <ul className="ml-8 space-y-1">
                {(q.options as Option[]).map((o) => (
                  <li key={o.id} className={`text-sm px-3 py-1.5 rounded-lg ${o.id === correctOf(q) ? 'bg-emerald-50 text-emerald-800 font-medium' : 'text-slate-700'}`}>
                    {o.id === correctOf(q) && <Icon name="check" label="Correct answer" className="w-3.5 h-3.5 mr-1" />}{o.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </section>

      {/* AI Generator */}
      {isModuleEnabled('ai_quiz_generation') && (
        <AiQuizGenerator quizId={quiz.id} onQuestionsAdded={handleAiQuestions} />
      )}

      {/* Add question */}
      {!adding ? (
        <div className="flex flex-col sm:flex-row gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => startAdding('MCQ')}>Add a multiple-choice question</Button>
          <Button variant="secondary" className="flex-1" onClick={() => startAdding('SHORT_ANSWER')}>Add a short-answer question</Button>
        </div>
      ) : (
        <form onSubmit={saveQuestion} noValidate className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="font-semibold text-slate-800">
            New {adding === 'MCQ' ? 'multiple-choice' : 'short-answer'} question
          </h3>
          <ErrorSummary errors={qErrors} labels={adding === 'MCQ' ? Q_LABELS : { body: Q_LABELS.body, points: Q_LABELS.points }} ids={Q_IDS} message={qServerError} />
          <Field id={Q_IDS.body} label={Q_LABELS.body} error={qErrors.body} required>
            {(p) => <textarea {...p} value={body} onChange={(e) => setBody(e.target.value)} rows={2} className={`${inputClass} resize-y`} />}
          </Field>

          {adding === 'MCQ' && (
            <fieldset className="space-y-2" aria-describedby={[qErrors.options && 'q-options-err', qErrors.correct && 'q-correct-err'].filter(Boolean).join(' ') || undefined}>
              <legend className="block text-sm font-medium text-slate-800">Options <span className="font-normal text-slate-600">(tick the correct one)</span></legend>
              {options.map((opt, i) => (
                <div key={opt.id} className="flex items-center gap-2">
                  <input
                    id={`q-correct-${i}`}
                    type="radio" name="correct" value={opt.id} checked={correctId === opt.id}
                    onChange={() => setCorrectId(opt.id)}
                    aria-label={`Option ${i + 1} is correct`}
                    className="h-5 w-5 shrink-0"
                  />
                  <label htmlFor={`q-option-${i}`} className="sr-only">Option {i + 1}</label>
                  <input
                    id={`q-option-${i}`}
                    value={opt.text}
                    onChange={(e) => setOptions((p) => p.map((o) => o.id === opt.id ? { ...o, text: e.target.value } : o))}
                    placeholder={`Option ${i + 1}`}
                    className={`${inputClass} flex-1`}
                  />
                </div>
              ))}
              {qErrors.options && <p id="q-options-err" className="text-sm text-rose-700">{qErrors.options}</p>}
              {qErrors.correct && <p id="q-correct-err" className="text-sm text-rose-700">{qErrors.correct}</p>}
            </fieldset>
          )}

          <div className="w-32">
            <Field id={Q_IDS.points} label={Q_LABELS.points} error={qErrors.points} required>
              {(p) => <input {...p} type="number" inputMode="decimal" min="0.5" step="0.5" value={points} onChange={(e) => setPoints(e.target.value)} className={inputClass} />}
            </Field>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAdding(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={saving} loadingText="Saving…">Add question</Button>
          </div>
        </form>
      )}

      {/* Short-answer marking */}
      {attempts.length > 0 && saQuestions.length > 0 && (
        <ShortAnswerReview
          attempts={attempts}
          questions={questions}
          saQuestions={saQuestions}
          keys={keys}
          onScoreUpdate={(attemptId, newScore) =>
            setAttempts((prev) => prev.map((a) => a.id === attemptId ? { ...a, score: newScore } : a))
          }
        />
      )}

      {/* Results */}
      {attempts.length > 0 && (
        <section aria-labelledby="quiz-results" className="space-y-2">
          <h2 id="quiz-results" className="text-sm font-semibold text-slate-700">Results ({attempts.length})</h2>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <TableScroll label="Quiz results">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium">Student</th>
                    <th className="px-4 py-2 text-center font-medium">Score</th>
                    <th className="px-4 py-2 text-center font-medium">%</th>
                    <th className="px-4 py-2 text-center font-medium">Tab switches</th>
                    <th className="px-4 py-2 text-right font-medium">Submitted</th>
                    <th className="px-4 py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((a) => {
                    const pct = a.score != null && a.max_score ? ((a.score / a.max_score) * 100).toFixed(1) : null;
                    return (
                      <Fragment key={a.id}>
                        <tr className="border-t border-slate-100">
                          <td className="px-4 py-2.5">{nameOf(a)}</td>
                          <td className="px-4 py-2.5 text-center tabular-nums">{a.score ?? '—'} / {a.max_score ?? '—'}</td>
                          <td className={`px-4 py-2.5 text-center font-medium ${pct ? parseFloat(pct) >= 70 ? 'text-emerald-700' : parseFloat(pct) >= 50 ? 'text-amber-700' : 'text-rose-700' : ''}`}>
                            {pct ? `${pct}%` : '—'}
                          </td>
                          <td className={`px-4 py-2.5 text-center ${a.tab_blur_count > 2 ? 'text-amber-700 font-medium' : 'text-slate-500'}`}>
                            {a.tab_blur_count}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-500 text-xs">
                            {a.submitted_at ? new Date(a.submitted_at).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : 'Not yet'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button onClick={() => setResetOpen(resetOpen === a.id ? null : a.id)} aria-expanded={resetOpen === a.id}
                              aria-label={`Reset ${nameOf(a)}’s attempt`}
                              className="min-h-9 px-2 rounded-lg text-xs text-rose-700 hover:text-rose-900 hover:bg-rose-50">
                              Reset
                            </button>
                          </td>
                        </tr>
                        {resetOpen === a.id && (
                          <tr className="border-t border-slate-100 bg-rose-50/40">
                            <td colSpan={6} className="px-4 py-3 space-y-2">
                              <label htmlFor={`reset-reason-${a.id}`} className="block text-sm text-slate-800">
                                This permanently deletes {nameOf(a)}&apos;s attempt so they can retake the quiz before the deadline. It can&apos;t be undone.
                                <span className="block font-medium mt-1">Reason (at least 10 characters)</span>
                              </label>
                              <textarea id={`reset-reason-${a.id}`} rows={2}
                                value={resetReason[a.id] ?? ''}
                                onChange={(e) => setResetReason((p) => ({ ...p, [a.id]: e.target.value }))}
                                aria-invalid={resetError[a.id] ? true : undefined}
                                aria-describedby={resetError[a.id] ? `reset-err-${a.id}` : undefined}
                                className={`${inputClass} resize-y`} />
                              {resetError[a.id] && <p id={`reset-err-${a.id}`} className="text-sm text-rose-700">{resetError[a.id]}</p>}
                              <div className="flex justify-end gap-2">
                                <Button variant="ghost" size="sm" onClick={() => setResetOpen(null)}>Cancel</Button>
                                <Button variant="danger" size="sm" onClick={() => resetAttempt(a)} loading={resetting[a.id]} loadingText="Resetting…">
                                  Delete attempt
                                </Button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          </div>
        </section>
      )}
    </div>
  );
}
