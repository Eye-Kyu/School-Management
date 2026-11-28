'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getCurrentUserRow } from '@/lib/supabase/currentUser';
import BackButton from '@/components/BackButton';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import type { FieldErrors } from '@/lib/forms/fieldErrors';
import { todayLocalIso } from '@/lib/forms/localDateTime';

type Grant = { id: string; substitute_user_id: string; class_id: string; grant_date: string; actions_allowed: string[] };

const ACTIONS = [
  { key: 'attendance', label: 'Take attendance' },
  { key: 'homework', label: 'Set homework' },
  { key: 'announcements', label: 'Post announcements' },
];
const ACTION_LABEL = Object.fromEntries(ACTIONS.map((a) => [a.key, a.label.toLowerCase()]));
const LABELS = { subUserId: 'Substitute teacher', classId: 'Class to cover', date: 'Date', actions: 'Allowed to' };
const IDS = { subUserId: 'sub-teacher', classId: 'sub-class', date: 'sub-date', actions: 'sub-action-attendance' };

const formatDay = (iso: string) =>
  new Date(`${iso}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export default function SubstitutesPage() {
  const supabase = createClient();
  const toast = useToast();
  const confirm = useConfirm();
  const today = todayLocalIso();
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [teachers, setTeachers] = useState<{ id: string; user_id: string; name: string }[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [subUserId, setSubUserId] = useState('');
  const [classId, setClassId] = useState('');
  // Local date: the UTC one is still yesterday before 03:00.
  const [date, setDate] = useState(today);
  const [actions, setActions] = useState(['attendance', 'homework']);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('substitute_grants')
      .select('id, substitute_user_id, class_id, grant_date, actions_allowed')
      .gte('grant_date', today)
      .order('grant_date').then(({ data }) => setGrants((data ?? []) as Grant[]));

    supabase.from('teachers').select('id, user_id, user:users!user_id(full_name)').then(({ data }) =>
      setTeachers((data ?? [])
        .map((t) => ({ id: t.id, user_id: t.user_id, name: ((t.user as { full_name?: string } | null)?.full_name ?? 'Unnamed teacher') }))
        .sort((a, b) => a.name.localeCompare(b.name))));

    supabase.from('classes').select('id, name').eq('is_active', true).order('name').then(({ data }) => setClasses(data ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Names come from the lists, so grants loaded with the page show names too
  // (they showed raw ids unless they were added during this visit).
  const teacherName = (userId: string) => teachers.find((t) => t.user_id === userId)?.name ?? 'Teacher';
  const className = (id: string) => classes.find((c) => c.id === id)?.name ?? 'Class';

  async function handleGrant(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs: FieldErrors = {};
    if (!subUserId) errs.subUserId = 'Choose the substitute teacher';
    if (!classId) errs.classId = 'Choose the class they will cover';
    if (!date) errs.date = 'Choose the day';
    else if (date < today) errs.date = 'Choose today or a later day';
    if (actions.length === 0) errs.actions = 'Allow at least one thing';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    // Was users.select().maybeSingle() with no filter, which finds no row in
    // a school with more than one user, so grants never saved.
    const me = await getCurrentUserRow('id, school_id');
    const { data, error } = await supabase.from('substitute_grants').upsert({
      school_id: me?.school_id,
      granted_by_id: me?.id,
      substitute_user_id: subUserId,
      class_id: classId,
      grant_date: date,
      actions_allowed: actions,
    }, { onConflict: 'substitute_user_id,class_id,grant_date' })
      .select('id, substitute_user_id, class_id, grant_date, actions_allowed').single();
    setSaving(false);

    if (error || !data) {
      setServerError(`Could not grant access${error?.message ? `: ${error.message}` : '. Please try again.'}`);
      return;
    }
    const grant = data as Grant;
    setGrants((p) => [grant, ...(p ?? []).filter((g) => g.id !== grant.id)].sort((a, b) => a.grant_date.localeCompare(b.grant_date)));
    toast.success(`${teacherName(subUserId)} can cover ${className(classId)} on ${formatDay(date)}`);
  }

  async function revokeGrant(g: Grant) {
    if (!(await confirm({
      title: `Revoke ${teacherName(g.substitute_user_id)}’s access?`,
      body: `They will no longer be able to cover ${className(g.class_id)} on ${formatDay(g.grant_date)}.`,
      confirmLabel: 'Revoke',
      tone: 'danger',
    }))) return;
    const { error } = await supabase.from('substitute_grants').delete().eq('id', g.id);
    if (error) { toast.error(`Could not revoke: ${error.message}`); return; }
    setGrants((p) => (p ?? []).filter((x) => x.id !== g.id));
    toast.success('Access revoked');
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-4">
        <BackButton href="/admin" />
        <div>
          <h1 className="text-2xl font-semibold">Substitute teachers</h1>
          <p className="text-sm text-slate-600 mt-0.5">Give a teacher access to another class for one day. It ends automatically at the end of that day.</p>
        </div>
      </div>

      <form onSubmit={handleGrant} noValidate className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="font-semibold text-slate-800">Grant access</h2>
        <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field id={IDS.subUserId} label={LABELS.subUserId} error={errors.subUserId} required>
            {(p) => (
              <select {...p} value={subUserId} onChange={(e) => setSubUserId(e.target.value)} className={inputClass}>
                <option value="">Choose a teacher</option>
                {teachers.map((t) => <option key={t.id} value={t.user_id}>{t.name}</option>)}
              </select>
            )}
          </Field>
          <Field id={IDS.classId} label={LABELS.classId} error={errors.classId} required>
            {(p) => (
              <select {...p} value={classId} onChange={(e) => setClassId(e.target.value)} className={inputClass}>
                <option value="">Choose a class</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
          </Field>
          <Field id={IDS.date} label={LABELS.date} error={errors.date} required>
            {(p) => <input {...p} type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />}
          </Field>
          <fieldset aria-describedby={errors.actions ? 'sub-actions-error' : undefined}>
            <legend className="block text-sm font-medium text-slate-800 mb-1">{LABELS.actions}</legend>
            <div className="space-y-1">
              {ACTIONS.map((a) => (
                <label key={a.key} className="flex items-center gap-2 min-h-9 text-sm text-slate-800 cursor-pointer">
                  <input
                    id={`sub-action-${a.key}`}
                    type="checkbox"
                    className="h-5 w-5 rounded border-slate-300"
                    checked={actions.includes(a.key)}
                    onChange={(e) => setActions((p) => e.target.checked ? [...p, a.key] : p.filter((x) => x !== a.key))}
                  />
                  {a.label}
                </label>
              ))}
            </div>
            {errors.actions && <p id="sub-actions-error" className="text-sm text-rose-700 mt-1">{errors.actions}</p>}
          </fieldset>
        </div>
        <Button type="submit" loading={saving} loadingText="Granting…">Grant access</Button>
      </form>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-700">Today and coming up</h2>
        {grants === null ? (
          <p className="text-sm text-slate-600">Loading…</p>
        ) : grants.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">No substitute access granted.</div>
        ) : (
          <ul className="space-y-2">
            {grants.map((g) => (
              <li key={g.id} className="flex items-center gap-4 bg-white border border-slate-200 rounded-xl px-5 py-3">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-800">{teacherName(g.substitute_user_id)}</p>
                  <p className="text-sm text-slate-600">
                    Covering {className(g.class_id)} · {g.grant_date === today ? 'Today' : formatDay(g.grant_date)} · can {g.actions_allowed.map((a) => ACTION_LABEL[a] ?? a).join(', ')}
                  </p>
                </div>
                <button
                  onClick={() => revokeGrant(g)}
                  aria-label={`Revoke ${teacherName(g.substitute_user_id)}, ${className(g.class_id)}`}
                  className="min-h-9 px-2 rounded-lg text-sm text-rose-700 hover:text-rose-900 hover:bg-rose-50 font-medium shrink-0"
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
