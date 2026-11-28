'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { CreateTimetableSlotInput } from '@school-manager/types';
import { DAYS, DAY_LABELS, formatTime } from '@/lib/utils/days';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { Icon } from '@/components/ui/Icon';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';

const LABELS = {
  classId: 'Class', subjectId: 'Subject', teacherId: 'Teacher', dayOfWeek: 'Day',
  startTime: 'Start time', endTime: 'End time', room: 'Room',
};
const IDS = {
  classId: 'slot-class', subjectId: 'slot-subject', teacherId: 'slot-teacher', dayOfWeek: 'slot-day',
  startTime: 'slot-start', endTime: 'slot-end', room: 'slot-room',
};
const DAY_NAMES: Record<string, string> = {
  MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday', THURSDAY: 'Thursday', FRIDAY: 'Friday',
  SATURDAY: 'Saturday', SUNDAY: 'Sunday',
};

type Slot = {
  id: string; day_of_week: string; start_time: string; end_time: string; room: string | null;
  class: { id: string; name: string };
  subject: { id: string; name: string; code: string };
  teacher: { id: string; user: { full_name: string } };
};
type ClassOption = { id: string; name: string; grade_level: number };
type SubjectOption = { id: string; name: string; code: string };
type TeacherOption = { id: string; user: { full_name: string } };

export default function TimetableClient({
  initialSlots, classes, subjects, teachers,
}: {
  initialSlots: Slot[];
  classes: ClassOption[];
  subjects: SubjectOption[];
  teachers: TeacherOption[];
}) {
  const router = useRouter();
  const [slots, setSlots] = useState(initialSlots);
  const [filterClass, setFilterClass] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [day, setDay] = useState('MONDAY');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [room, setRoom] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const displayed = filterClass ? slots.filter((s) => s.class.id === filterClass) : slots;
  const byDay = Object.fromEntries(
    DAYS.map((d) => [d, displayed.filter((s) => s.day_of_week === d)]),
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const result = CreateTimetableSlotInput.safeParse({
      classId, subjectId, teacherId,
      dayOfWeek: day,
      startTime, endTime,
      room: room.trim() || undefined,
    });
    if (!result.success) {
      setErrors(fieldErrors(result.error, {
        classId: 'Choose a class',
        subjectId: 'Choose a subject',
        teacherId: 'Choose a teacher',
        startTime: 'Enter a start time',
        // The schema's refine sits on endTime: blank, or not after the start.
        endTime: () => (endTime ? 'The end time must be after the start time' : 'Enter an end time'),
      }));
      return;
    }
    setErrors({});

    setLoading(true);
    try {
      const created = await apiFetch<Slot>('/timetable', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      setSlots((prev) => [...prev, created].sort((a, b) =>
        DAYS.indexOf(a.day_of_week as any) - DAYS.indexOf(b.day_of_week as any) ||
        a.start_time.localeCompare(b.start_time),
      ));
      setShowForm(false);
      setClassId(''); setSubjectId(''); setTeacherId('');
      setDay('MONDAY'); setStartTime(''); setEndTime(''); setRoom('');
      toast.success(`${created.subject?.name ?? 'Lesson'} added on ${DAY_NAMES[created.day_of_week] ?? created.day_of_week}`);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not add the slot. Please try again.');
    } finally { setLoading(false); }
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleDelete(id: string) {
    if (!(await confirm({ title: 'Remove this timetable slot?', confirmLabel: 'Remove', tone: 'danger' }))) return;
    try {
      await apiFetch(`/timetable/${id}`, { method: 'DELETE' });
      setSlots((prev) => prev.filter((s) => s.id !== id));
      router.refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not remove the slot'); }
  }

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="timetable-filter-class" className="sr-only">Show class</label>
        <select
          id="timetable-filter-class"
          value={filterClass}
          onChange={(e) => setFilterClass(e.target.value)}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-sm"
        >
          <option value="">All classes</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Button
          variant={showForm ? 'secondary' : 'primary'}
          aria-expanded={showForm}
          onClick={() => { setShowForm((v) => !v); setErrors({}); setServerError(null); }}
        >
          {showForm ? 'Cancel' : 'Add slot'}
        </Button>
      </div>

      {/* Add slot form */}
      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-lg">
          <h3 className="font-medium text-base">New timetable slot</h3>
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.classId} label={LABELS.classId} error={errors.classId} required>
              {(p) => (
                <select {...p} value={classId} onChange={(e) => setClassId(e.target.value)} className={inputClass}>
                  <option value="">Choose a class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.subjectId} label={LABELS.subjectId} error={errors.subjectId} required>
              {(p) => (
                <select {...p} value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={inputClass}>
                  <option value="">Choose a subject</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.teacherId} label={LABELS.teacherId} error={errors.teacherId} required>
              {(p) => (
                <select {...p} value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className={inputClass}>
                  <option value="">Choose a teacher</option>
                  {teachers.map((t) => <option key={t.id} value={t.id}>{t.user.full_name}</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.dayOfWeek} label={LABELS.dayOfWeek} error={errors.dayOfWeek} required>
              {(p) => (
                <select {...p} value={day} onChange={(e) => setDay(e.target.value)} className={inputClass}>
                  {DAYS.map((d) => <option key={d} value={d}>{DAY_NAMES[d] ?? d}</option>)}
                </select>
              )}
            </Field>
            <Field id={IDS.startTime} label={LABELS.startTime} error={errors.startTime} required>
              {(p) => <input {...p} type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.endTime} label={LABELS.endTime} error={errors.endTime} required>
              {(p) => <input {...p} type="time" min={startTime || undefined} value={endTime} onChange={(e) => setEndTime(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.room} label={`${LABELS.room} (optional)`} error={errors.room}>
              {(p) => <input {...p} value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Lab 1" className={inputClass} />}
            </Field>
          </div>
          <Button type="submit" loading={loading} loadingText="Adding…">Add slot</Button>
        </form>
      )}

      {/* Weekly grid */}
      {DAYS.map((d) => (
        <div key={d}>
          <h3 className="text-sm font-semibold text-slate-700 mb-2">
            {DAY_NAMES[d] ?? DAY_LABELS[d]}
          </h3>
          {byDay[d]?.length === 0 ? (
            <p className="text-sm text-slate-500 ml-2">No lessons</p>
          ) : (
            <div className="space-y-1.5">
              {byDay[d]?.map((slot) => (
                <div key={slot.id}
                  className="flex items-center justify-between bg-white border border-slate-200
                             rounded-lg px-4 py-2.5 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 min-w-0">
                    <span className="text-slate-600 sm:w-28 shrink-0 tabular-nums">
                      {formatTime(slot.start_time)} – {formatTime(slot.end_time)}
                    </span>
                    <span className="font-medium">{slot.subject.name}</span>
                    <span className="text-slate-600">{slot.class.name}</span>
                    <span className="text-slate-500 text-xs">{slot.teacher.user.full_name}</span>
                    {slot.room && <span className="text-xs text-slate-500">{slot.room}</span>}
                  </div>
                  <button onClick={() => handleDelete(slot.id)} aria-label={`Remove ${slot.subject.name}, ${slot.class.name}, ${DAY_NAMES[d] ?? d} ${formatTime(slot.start_time)}`}
                    className="-my-2 ml-2 p-2 rounded-lg text-slate-500 hover:text-red-600 transition-colors">
                    <Icon name="x" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
