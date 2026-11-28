'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { CreateClassInput } from '@school-manager/types';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';

const LABELS = { name: 'Name', gradeLevel: 'Grade level', stream: 'Stream' };
const IDS = { name: 'class-name', gradeLevel: 'class-grade-level', stream: 'class-stream' };

type ClassRow = { id: string; name: string; grade_level: number; stream: string | null };
type TeacherOption = { id: string; full_name: string; is_class_teacher_of: string | null };

export default function ClassesClient({
  initialClasses, teachers, unsignedReportCardTeacherIds,
}: {
  initialClasses: ClassRow[];
  teachers: TeacherOption[];
  unsignedReportCardTeacherIds: string[];
}) {
  const router = useRouter();
  const [classes, setClasses] = useState(initialClasses);
  const [classTeachers, setClassTeachers] = useState(teachers);
  const unsignedSet = new Set(unsignedReportCardTeacherIds);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [stream, setStream] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const result = CreateClassInput.safeParse({
      name: name.trim(),
      gradeLevel: Number(gradeLevel),
      stream: stream.trim() || undefined,
    });
    const next: FieldErrors = result.success ? {} : fieldErrors(result.error, {
      name: 'Enter the class name, e.g. Grade 5 Blue',
      gradeLevel: 'Enter a whole number from 0 to 20',
      stream: 'Keep the stream to 50 characters or fewer',
    });
    // The schema coerces, and Number('') is 0, so a blank grade level would
    // otherwise pass as grade 0.
    if (gradeLevel.trim() === '') next.gradeLevel = 'Enter the grade level, e.g. 5';
    setErrors(next);
    if (!result.success || Object.keys(next).length > 0) return;

    setLoading(true);
    try {
      const created = await apiFetch<ClassRow>('/classes', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      setClasses((prev) => [...prev, created].sort((a, b) => a.grade_level - b.grade_level || a.name.localeCompare(b.name)));
      setShowForm(false);
      setName(''); setGradeLevel(''); setStream('');
      toast.success(`${created.name} created`);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not create the class. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleSetClassTeacher(classId: string, className: string, newTeacherId: string) {
    const outgoing = classTeachers.find((t) => t.is_class_teacher_of === classId);
    const incoming = newTeacherId ? classTeachers.find((t) => t.id === newTeacherId) : null;

    const warnings: string[] = [];
    if (incoming?.is_class_teacher_of && incoming.is_class_teacher_of !== classId) {
      const displacedFrom = classes.find((c) => c.id === incoming.is_class_teacher_of);
      warnings.push(`${incoming.full_name} is already Class Teacher of ${displacedFrom?.name ?? 'another class'} — they will be removed from it.`);
    }
    if (outgoing && outgoing.id !== newTeacherId && unsignedSet.has(outgoing.id)) {
      warnings.push(`${outgoing.full_name} has not yet signed off this term's report cards for ${className}.`);
    }
    if (warnings.length > 0) {
      if (!(await confirm({ title: 'Change class teacher?', body: warnings.join('\n'), confirmLabel: 'Continue anyway' }))) return;
    }

    const prevClassTeachers = classTeachers;
    setClassTeachers((prev) => prev.map((t) => {
      if (t.id === newTeacherId) return { ...t, is_class_teacher_of: classId };
      if (t.is_class_teacher_of === classId) return { ...t, is_class_teacher_of: null };
      return t;
    }));

    try {
      await apiFetch(`/classes/${classId}/class-teacher`, {
        method: 'PATCH',
        body: JSON.stringify({ teacherId: newTeacherId || null }),
      });
      router.refresh();
    } catch (err) {
      setClassTeachers(prevClassTeachers);
      toast.error(err instanceof Error ? err.message : 'Failed to set class teacher');
    }
  }

  async function handleDelete(id: string) {
    if (!(await confirm({ title: 'Archive this class?', body: 'Students will remain, but the class will be hidden.', confirmLabel: 'Archive', tone: 'danger' }))) return;
    try {
      await apiFetch(`/classes/${id}`, { method: 'DELETE' });
      setClasses((prev) => prev.filter((c) => c.id !== id));
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete');
    }
  }

  return (
    <div className="space-y-4">
      <button
        onClick={() => setShowForm((v) => !v)}
        className="bg-slate-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-700"
      >
        {showForm ? 'Cancel' : '+ Add class'}
      </button>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-md">
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <Field id={IDS.name} label={LABELS.name} error={errors.name} required>
            {(p) => <input {...p} value={name} onChange={(e) => setName(e.target.value)} placeholder="Grade 5 Blue" className={inputClass} />}
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.gradeLevel} label={LABELS.gradeLevel} hint="0 to 20" error={errors.gradeLevel} required>
              {(p) => <input {...p} type="number" inputMode="numeric" min={0} max={20} value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.stream} label={`${LABELS.stream} (optional)`} error={errors.stream}>
              {(p) => <input {...p} value={stream} onChange={(e) => setStream(e.target.value)} placeholder="Blue" className={inputClass} />}
            </Field>
          </div>
          <Button type="submit" loading={loading} loadingText="Creating…">Create class</Button>
        </form>
      )}

      {classes.length === 0 ? (
        <p className="text-sm text-slate-500">No classes yet. Add your first class above.</p>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {classes.map((c) => {
            const currentClassTeacher = classTeachers.find((t) => t.is_class_teacher_of === c.id);
            return (
              <div key={c.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-sm">{c.name}</p>
                  <p className="text-xs text-slate-500">Grade {c.grade_level}{c.stream ? ` · ${c.stream}` : ''}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div>
                    <label htmlFor={`class-teacher-${c.id}`} className="block text-[11px] text-slate-500 mb-0.5">Class Teacher</label>
                    <select
                      id={`class-teacher-${c.id}`}
                      value={currentClassTeacher?.id ?? ''}
                      onChange={(e) => handleSetClassTeacher(c.id, c.name, e.target.value)}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs min-w-[160px]"
                    >
                      <option value="">None assigned</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>{t.full_name}</option>
                      ))}
                    </select>
                  </div>
                  <button onClick={() => handleDelete(c.id)}
                    className="text-xs text-slate-500 hover:text-red-600 transition-colors">
                    Archive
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
