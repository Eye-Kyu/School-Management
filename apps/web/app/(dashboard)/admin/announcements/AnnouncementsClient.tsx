'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { Icon } from '@/components/ui/Icon';
import { CreateAnnouncementInput } from '@school-manager/types';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';
import { todayLocalIso as todayIso } from '@/lib/forms/localDateTime';

type Announcement = {
  id: string;
  title: string;
  body: string;
  audience: string;
  target_grade_level: number | null;
  target_class_id: string | null;
  published_at: string;
  expires_at: string | null;
  author: { full_name: string };
};

type ClassOption = { id: string; name: string; grade_level: number };

const LABELS = {
  title: 'Title', body: 'Message', audience: 'Who should see this', targetGradeLevel: 'Grade',
  targetClassId: 'Class', expiresAt: 'Stop showing after',
};
const IDS = {
  title: 'ann-title', body: 'ann-body', audience: 'ann-audience', targetGradeLevel: 'ann-grade',
  targetClassId: 'ann-class', expiresAt: 'ann-expires',
};

const AUDIENCE_LABELS: Record<string, string> = {
  SCHOOL_WIDE: 'Everyone',
  TEACHERS: 'Teachers',
  PARENTS: 'Parents',
  GRADE: 'Grade',
  CLASS: 'Class',
};

export default function AnnouncementsClient({
  announcements: initial,
  classes,
  statsMap = {},
}: {
  announcements: Announcement[];
  classes: ClassOption[];
  statsMap?: Record<string, { sent: number; read: number }>;
}) {
  const router = useRouter();
  const [announcements, setAnnouncements] = useState(initial);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'SCHOOL_WIDE' | 'TEACHERS' | 'PARENTS' | 'GRADE' | 'CLASS'>('SCHOOL_WIDE');
  const [gradeLevel, setGradeLevel] = useState('');
  const [classId, setClassId] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    // Was: no client-side check, and a blank grade went out as Number('') = 0.
    const result = CreateAnnouncementInput.safeParse({
      title: title.trim(),
      body: body.trim(),
      audience,
      targetGradeLevel: audience === 'GRADE' && gradeLevel !== '' ? Number(gradeLevel) : undefined,
      targetClassId: audience === 'CLASS' && classId ? classId : undefined,
      expiresAt: expiresAt || undefined,
    });
    const errs: FieldErrors = result.success ? {} : fieldErrors(result.error, {
      title: 'Enter a title',
      body: 'Write the message',
      targetGradeLevel: 'Choose which grade',
      targetClassId: 'Choose which class',
      expiresAt: 'Enter a full date',
    });
    if (expiresAt && expiresAt < todayIso()) errs.expiresAt = 'Choose today or a later date';
    if (!result.success || Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});

    setSaving(true);
    try {
      const created = await apiFetch<Announcement>('/announcements', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      toast.success('Announcement posted');
      setAnnouncements((prev) => [created, ...prev]);
      setShowForm(false);
      setTitle(''); setBody(''); setAudience('SCHOOL_WIDE'); setGradeLevel(''); setClassId(''); setExpiresAt('');
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not post the announcement. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleDelete(id: string) {
    if (!(await confirm({ title: 'Delete this announcement?', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try {
      await apiFetch(`/announcements/${id}`, { method: 'DELETE' });
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the announcement');
    }
  }

  const uniqueGrades = [...new Set(classes.map((c) => c.grade_level))].sort((a, b) => a - b);

  return (
    <div className="space-y-5">
      <Button
        variant={showForm ? 'secondary' : 'primary'}
        aria-expanded={showForm}
        onClick={() => { setShowForm((v) => !v); setErrors({}); setServerError(null); }}
      >
        {showForm ? 'Cancel' : 'New announcement'}
      </Button>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-lg">
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <Field id={IDS.title} label={LABELS.title} error={errors.title} required>
            {(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="End of term exams begin next Monday" className={inputClass} />}
          </Field>
          <Field id={IDS.body} label={LABELS.body} error={errors.body} required>
            {(p) => <textarea {...p} value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={10000} className={`${inputClass} resize-y`} />}
          </Field>
          <Field id={IDS.audience} label={LABELS.audience} error={errors.audience}>
            {(p) => (
              <select {...p} value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)} className={inputClass}>
                <option value="SCHOOL_WIDE">Everyone: teachers and parents</option>
                <option value="TEACHERS">Teachers only</option>
                <option value="PARENTS">Parents only</option>
                <option value="GRADE">Parents and teachers of one grade</option>
                <option value="CLASS">Parents and teacher of one class</option>
              </select>
            )}
          </Field>
          {audience === 'GRADE' && (
            <Field id={IDS.targetGradeLevel} label={LABELS.targetGradeLevel} error={errors.targetGradeLevel} required>
              {(p) => (
                <select {...p} value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)} className={inputClass}>
                  <option value="">Choose a grade</option>
                  {uniqueGrades.map((g) => <option key={g} value={g}>Grade {g}</option>)}
                </select>
              )}
            </Field>
          )}
          {audience === 'CLASS' && (
            <Field id={IDS.targetClassId} label={LABELS.targetClassId} error={errors.targetClassId} required>
              {(p) => (
                <select {...p} value={classId} onChange={(e) => setClassId(e.target.value)} className={inputClass}>
                  <option value="">Choose a class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </Field>
          )}
          <Field id={IDS.expiresAt} label={`${LABELS.expiresAt} (optional)`} hint="Leave blank to keep it showing." error={errors.expiresAt}>
            {(p) => <input {...p} type="date" min={todayIso()} value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className={inputClass} />}
          </Field>
          <Button type="submit" loading={saving} loadingText="Posting…">Post announcement</Button>
        </form>
      )}

      {announcements.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-10 text-center text-sm text-slate-600">
          No announcements yet.
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => {
            const isExpired = !!a.expires_at && a.expires_at < new Date().toISOString().slice(0, 10);
            return (
            <div key={a.id} className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5 font-medium">
                      {AUDIENCE_LABELS[a.audience]}
                      {a.audience === 'GRADE' && a.target_grade_level != null ? ` ${a.target_grade_level}` : ''}
                    </span>
                    {isExpired && (
                      <span className="text-xs bg-rose-50 text-rose-600 rounded px-2 py-0.5 font-medium">
                        Expired
                      </span>
                    )}
                    <span className="text-xs text-slate-500">
                      {new Date(a.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  <p className="font-medium">{a.title}</p>
                  <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{a.body}</p>
                  <p className="text-xs text-slate-500 mt-2">Posted by {a.author?.full_name}</p>
                  {statsMap[a.id] && (
                    <div className="flex gap-3 mt-2">
                      <span className="text-xs text-slate-500">
                        {statsMap[a.id]!.sent} notified
                      </span>
                      <span className="text-xs text-emerald-700">
                        {statsMap[a.id]!.read} read ({statsMap[a.id]!.sent > 0 ? Math.round((statsMap[a.id]!.read / statsMap[a.id]!.sent) * 100) : 0}%)
                      </span>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => handleDelete(a.id)}
                  aria-label={`Delete announcement: ${a.title}`}
                  className="-m-2 p-2 rounded-lg text-slate-500 hover:text-red-600 transition-colors shrink-0"
                >
                  <Icon name="x" />
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
