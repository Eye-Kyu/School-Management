'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/api';
import BackButton from '@/components/BackButton';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';
import type { FieldErrors } from '@/lib/forms/fieldErrors';
import { todayLocalIso } from '@/lib/forms/localDateTime';

type Student = { id: string; full_name: string; class_id: string; class_name: string };
type Point = { id: string; category: string; points: number; reason: string; date: string; student_id: string };
const REASON_CATEGORIES = ['academic', 'attendance', 'citizenship', 'leadership', 'other'] as const;
const LABELS = { studentId: 'Student', points: 'Points', reason: 'Reason' };
const IDS = { studentId: 'bp-student', points: 'bp-points', reason: 'bp-reason' };

const formatDay = (iso: string) =>
  new Date(`${iso}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export default function TeacherBehaviourPage() {
  const supabase = createClient();
  const [students, setStudents] = useState<Student[]>([]);
  const [points, setPoints] = useState<Point[]>([]);
  const [studentId, setStudentId] = useState('');
  const [category, setCategory] = useState<'POSITIVE' | 'NEGATIVE'>('POSITIVE');
  const [reasonCategory, setReasonCategory] = useState<typeof REASON_CATEGORIES[number]>('academic');
  const [pts, setPts] = useState('1');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [teacherId, setTeacherId] = useState('');
  const [userId, setUserId] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    (async () => {
      const { data: { user: authUser } } = await supabase.auth.getUser();
      const { data: userRow } = await supabase.from('users').select('id').eq('auth_id', authUser?.id ?? '').maybeSingle();
      setUserId(userRow?.id ?? '');
      const { data: teacher } = await supabase.from('teachers').select('id, is_class_teacher_of').eq('user_id', userRow?.id ?? '').maybeSingle();
      setTeacherId(teacher?.id ?? '');

      // A Class Teacher can mark points for their whole class with no
      // subject_assignments row at all — the RLS bp_insert policy allows
      // either condition, so the student picker needs to reflect both too.
      const { data: assigns } = await supabase.from('subject_assignments')
        .select('class:classes(id, name)').eq('teacher_id', teacher?.id ?? '');
      const classIds = [
        ...new Set([
          ...(assigns ?? []).map((a) => (a.class as any)?.id).filter(Boolean),
          ...(teacher?.is_class_teacher_of ? [teacher.is_class_teacher_of] : []),
        ]),
      ];

      const { data: stds } = classIds.length
        ? await supabase.from('students').select('id, user:users!user_id(full_name), class:classes!current_class_id(id, name)')
            .in('current_class_id', classIds).eq('is_active', true)
        : { data: [] };
      setStudents((stds ?? []).map((s) => ({
        id: s.id,
        full_name: ((s.user as any)?.full_name ?? '—') as string,
        class_id: ((s.class as any)?.id ?? '') as string,
        class_name: ((s.class as any)?.name ?? '—') as string,
      })));

      const { data: bp } = await supabase.from('behaviour_points')
        .select('id, category, points, reason, date, student_id')
        .eq('teacher_id', teacher?.id ?? '')
        .order('date', { ascending: false }).limit(50);
      setPoints((bp ?? []) as Point[]);
      setLoaded(true);
    })();
  }, []);

  async function handleLog(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const n = Number(pts);
    const errs: FieldErrors = {};
    if (!studentId) errs.studentId = 'Choose a student';
    if (!Number.isInteger(n) || n < 1 || n > 10) errs.points = 'Enter a whole number from 1 to 10';
    if (!reason.trim()) errs.reason = 'Say briefly what happened';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    const { data: { user: authUser } } = await supabase.auth.getUser();
    const { data: userRow } = await supabase.from('users').select('id, school_id').eq('auth_id', authUser?.id ?? '').maybeSingle();
    const student = students.find((s) => s.id === studentId);
    const { data, error } = await supabase.from('behaviour_points').insert({
      school_id: userRow?.school_id,
      student_id: studentId,
      teacher_id: teacherId,
      awarded_by_user_id: userId,
      class_context_id: student?.class_id || null,
      category,
      reason_category: reasonCategory,
      points: n,
      reason: reason.trim(),
      // Local date: the UTC one is still yesterday before 03:00 in Nairobi.
      date: todayLocalIso(),
    }).select('id, category, points, reason, date, student_id').single();
    setSaving(false);
    // Was ignored: a refused insert just cleared the reason as if it saved.
    if (error || !data) {
      setServerError(error?.message ? `Could not save: ${error.message}` : 'Could not save the entry. Please try again.');
      return;
    }
    setPoints((p) => [data as Point, ...p]);
    // Fire-and-forget — the leaderboard's 60s cache doesn't need to wait
    // out its full TTL for a point the same teacher just marked.
    apiFetch('/behaviour/cache-bust', { method: 'POST' }).catch(() => {});
    toast.success(`${category === 'POSITIVE' ? '+' : '−'}${n} logged for ${student?.full_name ?? 'student'}`);
    setReason('');
  }

  const studentMap = Object.fromEntries(students.map((s) => [s.id, s]));

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-4">
        <BackButton href="/teacher" />
        <div>
          <h1 className="text-2xl font-semibold">Behaviour log</h1>
          <p className="text-sm text-slate-600 mt-0.5">Record positive or negative behaviour points.</p>
        </div>
      </div>

      <form onSubmit={handleLog} noValidate className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field
            id={IDS.studentId}
            label={LABELS.studentId}
            hint={loaded && students.length === 0 ? 'You have no classes with students yet.' : undefined}
            error={errors.studentId}
            required
          >
            {(p) => (
              <select {...p} value={studentId} onChange={(e) => setStudentId(e.target.value)} className={inputClass}>
                <option value="">{loaded ? 'Choose a student' : 'Loading students…'}</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.class_name})</option>)}
              </select>
            )}
          </Field>
          <fieldset>
            <legend className="block text-sm font-medium text-slate-800 mb-1">Type</legend>
            <div className="flex gap-2">
              <button type="button" onClick={() => setCategory('POSITIVE')} aria-pressed={category === 'POSITIVE'}
                className={`flex-1 min-h-10 rounded-lg text-sm font-medium border transition-colors ${category === 'POSITIVE' ? 'bg-emerald-700 text-white border-emerald-700' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                Positive
              </button>
              <button type="button" onClick={() => setCategory('NEGATIVE')} aria-pressed={category === 'NEGATIVE'}
                className={`flex-1 min-h-10 rounded-lg text-sm font-medium border transition-colors ${category === 'NEGATIVE' ? 'bg-rose-600 text-white border-rose-600' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                Negative
              </button>
            </div>
          </fieldset>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field id={IDS.points} label={LABELS.points} error={errors.points} required>
            {(p) => <input {...p} type="number" inputMode="numeric" min={1} max={10} step={1} value={pts} onChange={(e) => setPts(e.target.value)} className={inputClass} />}
          </Field>
          <Field id="bp-category" label="Category">
            {(p) => (
              <select {...p} value={reasonCategory} onChange={(e) => setReasonCategory(e.target.value as typeof reasonCategory)} className={`${inputClass} capitalize`}>
                {REASON_CATEGORIES.map((c) => <option key={c} value={c} className="capitalize">{c}</option>)}
              </select>
            )}
          </Field>
          <div className="col-span-2">
            <Field id={IDS.reason} label={LABELS.reason} error={errors.reason} required>
              {(p) => <input {...p} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. Helped a classmate" className={inputClass} />}
            </Field>
          </div>
        </div>
        <Button type="submit" loading={saving} loadingText="Logging…">Log behaviour</Button>
      </form>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-700">Recent entries</h2>
        {points.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">No entries yet.</div>
        ) : points.map((p) => (
          <div key={p.id} className={`flex items-center gap-3 bg-white border rounded-xl px-4 py-3 ${p.category === 'POSITIVE' ? 'border-emerald-100' : 'border-rose-100'}`}>
            <span className={`text-sm font-bold w-8 text-center ${p.category === 'POSITIVE' ? 'text-emerald-700' : 'text-rose-700'}`}>
              <span className="sr-only">{p.category === 'POSITIVE' ? 'Positive' : 'Negative'} </span>
              <span aria-hidden="true">{p.category === 'POSITIVE' ? '+' : '−'}</span>{p.points}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-800 truncate">{studentMap[p.student_id]?.full_name ?? '—'}</p>
              <p className="text-xs text-slate-500">{p.reason} · {formatDay(p.date)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
