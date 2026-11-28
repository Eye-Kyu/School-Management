'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, API_BASE } from '@/lib/api';
import { CreateEventInput } from '@school-manager/types';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { TableScroll } from '@/components/ui/TableScroll';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button, buttonClass } from '@/components/ui/Button';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';
import { fromLocalInput, toLocalInput } from '@/lib/forms/localDateTime';

type SchoolEvent = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  event_type: string;
  audience: string;
  target_grade_level: number | null;
  target_class_id: string | null;
};

type ClassOption = { id: string; name: string; grade_level: number };

const EVENT_TYPES = ['GENERAL', 'EXAM', 'HOLIDAY', 'PTA', 'SPORTS'] as const;
const AUDIENCES = ['SCHOOL_WIDE', 'GRADE', 'CLASS'] as const;

const TYPE_LABELS: Record<string, string> = {
  GENERAL: 'General', EXAM: 'Exam', HOLIDAY: 'Holiday', PTA: 'PTA Meeting', SPORTS: 'Sports',
};
const TYPE_COLORS: Record<string, string> = {
  GENERAL: 'bg-slate-100 text-slate-700',
  EXAM: 'bg-red-100 text-red-700',
  HOLIDAY: 'bg-green-100 text-green-700',
  PTA: 'bg-blue-100 text-blue-700',
  SPORTS: 'bg-orange-100 text-orange-700',
};
const AUDIENCE_LABELS: Record<string, string> = { SCHOOL_WIDE: 'Everyone', GRADE: 'A grade', CLASS: 'A class' };

const LABELS = {
  title: 'Title', description: 'Description', startsAt: 'Start', endsAt: 'End',
  eventType: 'Type', audience: 'Audience', targetGradeLevel: 'Grade', targetClassId: 'Class',
};
const IDS = {
  title: 'event-title', description: 'event-description', startsAt: 'event-start', endsAt: 'event-end',
  eventType: 'event-type', audience: 'event-audience', targetGradeLevel: 'event-grade', targetClassId: 'event-class',
};

function formatDate(iso: string, allDay: boolean) {
  const d = new Date(iso);
  if (allDay) return d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
  return d.toLocaleString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

type FormState = {
  title: string; description: string; start: string; end: string; allDay: boolean;
  eventType: string; audience: string; gradeLevel: string; classId: string;
};

const EMPTY: FormState = {
  title: '', description: '', start: '', end: '', allDay: false,
  eventType: 'GENERAL', audience: 'SCHOOL_WIDE', gradeLevel: '', classId: '',
};

export default function EventsClient({
  events: initial,
  classes,
}: {
  events: SchoolEvent[];
  classes: ClassOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const titleId = useId();
  const [events, setEvents] = useState(initial);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<SchoolEvent | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const uniqueGrades = [...new Set(classes.map((c) => c.grade_level))].sort((a, b) => a - b);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEscapeKey(showForm && !saving, () => setShowForm(false));

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setErrors({}); setServerError(null);
    setShowForm(true);
  }

  function openEdit(ev: SchoolEvent) {
    setEditing(ev);
    setForm({
      title: ev.title,
      description: ev.description ?? '',
      start: toLocalInput(ev.starts_at, ev.all_day),
      end: toLocalInput(ev.ends_at, ev.all_day),
      allDay: ev.all_day,
      eventType: ev.event_type,
      audience: ev.audience,
      gradeLevel: ev.target_grade_level != null ? String(ev.target_grade_level) : '',
      classId: ev.target_class_id ?? '',
    });
    setErrors({}); setServerError(null);
    setShowForm(true);
  }

  // Keep the dates when switching all-day on/off (was: both cleared).
  function toggleAllDay(allDay: boolean) {
    setForm((f) => ({
      ...f,
      allDay,
      start: allDay ? f.start.slice(0, 10) : f.start ? `${f.start.slice(0, 10)}T08:00` : '',
      end: allDay ? f.end.slice(0, 10) : f.end ? `${f.end.slice(0, 10)}T17:00` : '',
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const startsAt = fromLocalInput(form.start);
    const endsAt = fromLocalInput(form.end, { endOfDay: form.allDay });
    const result = CreateEventInput.safeParse({
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      startsAt: startsAt ?? undefined,
      endsAt: endsAt ?? undefined,
      allDay: form.allDay,
      eventType: form.eventType,
      audience: form.audience,
      targetGradeLevel: form.audience === 'GRADE' && form.gradeLevel !== '' ? Number(form.gradeLevel) : undefined,
      targetClassId: form.audience === 'CLASS' && form.classId ? form.classId : undefined,
    });
    const errs: FieldErrors = result.success ? {} : fieldErrors(result.error, {
      title: 'Enter a title for the event',
      description: 'Keep the description under 1,000 characters',
      startsAt: form.allDay ? 'Enter the first day' : 'Enter when the event starts',
      endsAt: form.allDay ? 'Enter the last day' : 'Enter when the event ends',
    });
    if (startsAt && endsAt && endsAt < startsAt) errs.endsAt = 'The end cannot be before the start';
    if (form.audience === 'GRADE' && form.gradeLevel === '') errs.targetGradeLevel = 'Choose which grade';
    if (form.audience === 'CLASS' && !form.classId) errs.targetClassId = 'Choose which class';
    if (!result.success || Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});

    setSaving(true);
    try {
      const payload = result.data;
      if (editing) {
        const updated = await apiFetch<SchoolEvent>(`/events/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        setEvents((prev) => prev.map((ev) => (ev.id === editing.id ? updated : ev)));
        toast.success('Event updated');
      } else {
        const created = await apiFetch<SchoolEvent>('/events', { method: 'POST', body: JSON.stringify(payload) });
        setEvents((prev) => [...prev, created].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
        toast.success(`${created.title} added`);
      }
      setShowForm(false);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not save the event. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(ev: SchoolEvent) {
    if (!(await confirm({ title: `Delete “${ev.title}”?`, confirmLabel: 'Delete', tone: 'danger' }))) return;
    try {
      await apiFetch(`/events/${ev.id}`, { method: 'DELETE' });
      setEvents((prev) => prev.filter((x) => x.id !== ev.id));
      toast.success('Event deleted');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the event');
    }
  }

  const now = new Date();
  const upcoming = events.filter((ev) => new Date(ev.ends_at) >= now);
  const past = events.filter((ev) => new Date(ev.ends_at) < now);
  const dateType = form.allDay ? 'date' : 'datetime-local';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">{events.length} event{events.length !== 1 ? 's' : ''} total</p>
        <div className="flex gap-2">
          <a href={`${API_BASE}/events/ics`} className={buttonClass('secondary')}>
            Export calendar (.ics)
          </a>
          <Button onClick={openCreate}>Add event</Button>
        </div>
      </div>

      {events.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-600 text-sm">
          No events yet. Add the first one.
        </div>
      )}

      {upcoming.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">Upcoming</h2>
          <EventTable label="Upcoming events" events={upcoming} onEdit={openEdit} onDelete={handleDelete} />
        </section>
      )}

      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">Past</h2>
          <EventTable label="Past events" events={past} onEdit={openEdit} onDelete={handleDelete} />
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
            aria-labelledby={titleId}
            className="w-full max-w-lg rounded-xl bg-white shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h2 id={titleId} className="text-lg font-semibold">{editing ? 'Edit event' : 'New event'}</h2>
            <form onSubmit={handleSave} noValidate className="space-y-4">
              <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
              <Field id={IDS.title} label={LABELS.title} error={errors.title} required>
                {/* eslint-disable-next-line jsx-a11y/no-autofocus -- first field of a dialog the user just opened */}
                {(p) => <input {...p} autoFocus value={form.title} maxLength={200} onChange={(e) => set('title', e.target.value)} className={inputClass} />}
              </Field>
              <Field id={IDS.description} label={`${LABELS.description} (optional)`} error={errors.description}>
                {(p) => <textarea {...p} value={form.description} rows={2} maxLength={1000} onChange={(e) => set('description', e.target.value)} className={`${inputClass} resize-y`} />}
              </Field>
              <div className="flex items-center gap-2">
                <input
                  id="event-all-day" type="checkbox" checked={form.allDay}
                  onChange={(e) => toggleAllDay(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300"
                />
                <label htmlFor="event-all-day" className="text-sm text-slate-800">All-day event</label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field id={IDS.startsAt} label={form.allDay ? 'First day' : LABELS.startsAt} error={errors.startsAt} required>
                  {(p) => <input {...p} type={dateType} value={form.start} onChange={(e) => set('start', e.target.value)} className={inputClass} />}
                </Field>
                <Field id={IDS.endsAt} label={form.allDay ? 'Last day' : LABELS.endsAt} error={errors.endsAt} required>
                  {(p) => <input {...p} type={dateType} min={form.start || undefined} value={form.end} onChange={(e) => set('end', e.target.value)} className={inputClass} />}
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field id={IDS.eventType} label={LABELS.eventType} error={errors.eventType}>
                  {(p) => (
                    <select {...p} value={form.eventType} onChange={(e) => set('eventType', e.target.value)} className={inputClass}>
                      {EVENT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                    </select>
                  )}
                </Field>
                <Field id={IDS.audience} label={LABELS.audience} error={errors.audience}>
                  {(p) => (
                    <select
                      {...p}
                      value={form.audience}
                      onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value, gradeLevel: '', classId: '' }))}
                      className={inputClass}
                    >
                      {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_LABELS[a]}</option>)}
                    </select>
                  )}
                </Field>
              </div>
              {form.audience === 'GRADE' && (
                <Field id={IDS.targetGradeLevel} label={LABELS.targetGradeLevel} error={errors.targetGradeLevel} required>
                  {(p) => (
                    <select {...p} value={form.gradeLevel} onChange={(e) => set('gradeLevel', e.target.value)} className={inputClass}>
                      <option value="">Choose a grade</option>
                      {uniqueGrades.map((g) => <option key={g} value={g}>Grade {g}</option>)}
                    </select>
                  )}
                </Field>
              )}
              {form.audience === 'CLASS' && (
                <Field id={IDS.targetClassId} label={LABELS.targetClassId} error={errors.targetClassId} required>
                  {(p) => (
                    <select {...p} value={form.classId} onChange={(e) => set('classId', e.target.value)} className={inputClass}>
                      <option value="">Choose a class</option>
                      {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  )}
                </Field>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setShowForm(false)} disabled={saving}>Cancel</Button>
                <Button type="submit" loading={saving} loadingText="Saving…">
                  {editing ? 'Save changes' : 'Create event'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function EventTable({
  label,
  events,
  onEdit,
  onDelete,
}: {
  label: string;
  events: SchoolEvent[];
  onEdit: (ev: SchoolEvent) => void;
  onDelete: (ev: SchoolEvent) => void;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <TableScroll label={label}>
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-slate-600">Event</th>
              <th className="px-4 py-3 text-left font-medium text-slate-600">Type</th>
              <th className="px-4 py-3 text-left font-medium text-slate-600">Date</th>
              <th className="px-4 py-3 text-left font-medium text-slate-600">Audience</th>
              <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {events.map((ev) => (
              <tr key={ev.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium text-slate-800">{ev.title}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_COLORS[ev.event_type] ?? 'bg-slate-100 text-slate-600'}`}>
                    {TYPE_LABELS[ev.event_type] ?? ev.event_type}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDate(ev.starts_at, ev.all_day)}</td>
                <td className="px-4 py-3 text-slate-600">
                  {ev.audience === 'SCHOOL_WIDE' ? 'Everyone' : ev.audience === 'GRADE' ? `Grade ${ev.target_grade_level}` : 'Class'}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-1">
                    <button onClick={() => onEdit(ev)} aria-label={`Edit ${ev.title}`}
                      className="min-h-9 px-2 rounded-lg text-sm text-slate-600 hover:text-slate-900 hover:bg-slate-100">Edit</button>
                    <button onClick={() => onDelete(ev)} aria-label={`Delete ${ev.title}`}
                      className="min-h-9 px-2 rounded-lg text-sm text-rose-700 hover:text-rose-900 hover:bg-rose-50">Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </div>
  );
}
