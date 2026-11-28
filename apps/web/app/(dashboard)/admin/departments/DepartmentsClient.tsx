'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { CreateDepartmentInput } from '@school-manager/types';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';

const LABELS = { name: 'Name', description: 'Description' };
const IDS = { name: 'department-name', description: 'department-description' };

type DepartmentRow = {
  id: string; name: string; description: string | null; teacher_count: number;
  department_head_user_id: string | null; head_name: string | null;
};
type TeacherOption = { userId: string; departmentId: string | null; fullName: string };

export default function DepartmentsClient({ initialDepartments, teachers }: { initialDepartments: DepartmentRow[]; teachers: TeacherOption[] }) {
  const router = useRouter();
  const [departments, setDepartments] = useState(initialDepartments);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingHeadFor, setSavingHeadFor] = useState<string | null>(null);

  async function handleSetHead(department: DepartmentRow, teacherUserId: string) {
    setSavingHeadFor(department.id);
    const value = teacherUserId || null;
    try {
      await apiFetch(`/departments/${department.id}/head`, { method: 'PATCH', body: JSON.stringify({ teacherUserId: value }) });
      const headName = value ? teachers.find((t) => t.userId === value)?.fullName ?? null : null;
      setDepartments((prev) => prev.map((d) => (d.id === department.id ? { ...d, department_head_user_id: value, head_name: headName } : d)));
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change the department head');
    } finally {
      setSavingHeadFor(null);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const result = CreateDepartmentInput.safeParse({ name: name.trim(), description: description.trim() || undefined });
    if (!result.success) {
      setErrors(fieldErrors(result.error, {
        name: 'Enter a department name, e.g. Mathematics',
        description: 'Keep the description under 1,000 characters',
      }));
      return;
    }
    setErrors({});

    setLoading(true);
    try {
      const created = await apiFetch<{ id: string; name: string; description: string | null }>('/departments', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      setDepartments((prev) => [...prev, { ...created, teacher_count: 0, department_head_user_id: null, head_name: null }].sort((a, b) => a.name.localeCompare(b.name)));
      setShowForm(false); setName(''); setDescription('');
      toast.success(`${created.name} added`);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not create the department. Please try again.');
    } finally { setLoading(false); }
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleDelete(id: string) {
    if (!(await confirm({ title: 'Delete this department?', body: 'Teachers assigned to it will become unassigned.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try {
      await apiFetch(`/departments/${id}`, { method: 'DELETE' });
      setDepartments((prev) => prev.filter((d) => d.id !== id));
      router.refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not delete the department'); }
  }

  return (
    <div className="space-y-4">
      <Button
        variant={showForm ? 'secondary' : 'primary'}
        aria-expanded={showForm}
        onClick={() => { setShowForm((v) => !v); setErrors({}); setServerError(null); }}
      >
        {showForm ? 'Cancel' : 'Add department'}
      </Button>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-md">
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <Field id={IDS.name} label={LABELS.name} error={errors.name} required>
            {(p) => <input {...p} value={name} onChange={(e) => setName(e.target.value)} placeholder="Mathematics" className={inputClass} />}
          </Field>
          <Field id={IDS.description} label={`${LABELS.description} (optional)`} error={errors.description}>
            {(p) => <textarea {...p} value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={`${inputClass} resize-y`} />}
          </Field>
          <Button type="submit" loading={loading} loadingText="Creating…">Create department</Button>
        </form>
      )}

      {departments.length === 0 ? (
        <p className="text-sm text-slate-500">No departments yet.</p>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {departments.map((d) => {
            const eligibleTeachers = teachers.filter((t) => t.departmentId === d.id);
            return (
              <div key={d.id} className="flex flex-wrap items-center justify-between px-5 py-3 gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="font-medium text-sm">{d.name}</p>
                  <p className="text-xs text-slate-500">
                    {d.teacher_count} teacher{d.teacher_count !== 1 ? 's' : ''}
                    {d.description ? ` · ${d.description}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor={`dept-head-${d.id}`} className="text-sm text-slate-600">Head</label>
                    <select
                      id={`dept-head-${d.id}`}
                      aria-busy={savingHeadFor === d.id || undefined}
                      value={d.department_head_user_id ?? ''}
                      onChange={(e) => handleSetHead(d, e.target.value)}
                      disabled={savingHeadFor === d.id}
                      className="min-h-9 text-base sm:text-sm rounded-lg border border-slate-300 bg-white px-2 disabled:opacity-50"
                    >
                      <option value="">None</option>
                      {eligibleTeachers.map((t) => (
                        <option key={t.userId} value={t.userId}>{t.fullName}</option>
                      ))}
                    </select>
                  </div>
                  <button onClick={() => handleDelete(d.id)} aria-label={`Delete ${d.name}`}
                    className="min-h-9 px-2 rounded-lg text-sm text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors">Delete</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
