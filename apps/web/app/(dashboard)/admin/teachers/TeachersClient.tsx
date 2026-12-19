'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { CreateTeacherInput } from '@school-manager/types';
import { Badge } from '@school-manager/ui';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';
import { normalizePhone, PHONE_HINT } from '@/lib/forms/phone';
import { InviteNotice, ResendInviteButton, type InviteResult } from '@/components/admin/InviteNotice';

const LABELS = { fullName: 'Full name', email: 'Email', phone: 'Phone', staffNo: 'Staff number', departmentId: 'Department' };
const IDS = { fullName: 'teacher-name', email: 'teacher-email', phone: 'teacher-phone', staffNo: 'teacher-staff-no', departmentId: 'teacher-dept' };

type Department = { id: string; name: string };
type TeacherRow = {
  id: string;
  staff_no: string;
  department_id: string | null;
  department_row: Department | null;
  user: { id: string; full_name: string; email: string | null; phone: string | null; is_active: boolean };
  headOfDepartment?: string | null;
};

export default function TeachersClient({
  initialTeachers,
  departments,
}: {
  initialTeachers: TeacherRow[];
  departments: Department[];
}) {
  const router = useRouter();
  const [teachers, setTeachers] = useState(initialTeachers);
  const [showForm, setShowForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [staffNo, setStaffNo] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [inviteFor, setInviteFor] = useState<{ name: string; invite: InviteResult | null } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [filterDept, setFilterDept] = useState('');

  const visibleTeachers = filterDept
    ? teachers.filter((t) => (filterDept === '__none__' ? !t.department_id : t.department_id === filterDept))
    : teachers;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const result = CreateTeacherInput.safeParse({
      fullName: fullName.trim(),
      email: email.trim() || undefined,
      phone: normalizePhone(phone) || undefined,
      staffNo: staffNo.trim(),
      departmentId: departmentId || undefined,
    });
    if (!result.success) {
      setErrors(fieldErrors(result.error, {
        fullName: 'Enter the teacher’s full name (at least 2 characters)',
        email: 'Enter a valid email address, e.g. name@school.ac.ke',
        phone: `Enter a valid phone number, ${PHONE_HINT}`,
        staffNo: 'Enter the staff number',
      }));
      return;
    }
    setErrors({});

    setLoading(true);
    try {
      const created = await apiFetch<Omit<TeacherRow, 'user' | 'department_row'> & { userId: string; invite: InviteResult | null }>('/teachers', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      setInviteFor({ name: result.data.fullName, invite: created.invite });
      // The API returns the teachers row only; fill in the user from the form.
      setTeachers((prev) => [...prev, {
        ...created,
        user: {
          id: created.userId, full_name: result.data.fullName, email: result.data.email ?? null,
          phone: result.data.phone ?? null, is_active: true,
        },
        department_row: departments.find((d) => d.id === departmentId) ?? null,
      }]);
      setShowForm(false);
      setFullName(''); setEmail(''); setPhone(''); setStaffNo(''); setDepartmentId('');
      toast.success(`${result.data.fullName} added`);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not add the teacher. Please try again.');
    } finally { setLoading(false); }
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleDeactivate(id: string) {
    if (!(await confirm({ title: 'Deactivate this teacher?', confirmLabel: 'Deactivate', tone: 'danger' }))) return;
    try {
      await apiFetch(`/teachers/${id}`, { method: 'DELETE' });
      setTeachers((prev) => prev.filter((t) => t.id !== id));
      router.refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed'); }
  }

  async function handleReassign(teacherId: string, newDepartmentId: string) {
    const prev = teachers;
    setTeachers((p) => p.map((t) => t.id === teacherId
      ? { ...t, department_id: newDepartmentId || null, department_row: departments.find((d) => d.id === newDepartmentId) ?? null }
      : t));
    try {
      await apiFetch(`/teachers/${teacherId}`, {
        method: 'PATCH',
        body: JSON.stringify({ departmentId: newDepartmentId || null }),
      });
      router.refresh();
    } catch (err) {
      setTeachers(prev); // revert on failure
      toast.error(err instanceof Error ? err.message : 'Failed to reassign department');
    }
  }

  return (
    <div className="space-y-4">
      {inviteFor && (
        <InviteNotice name={inviteFor.name} invite={inviteFor.invite} onDismiss={() => setInviteFor(null)} />
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={() => setShowForm((v) => !v)}
          className="bg-slate-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-700">
          {showForm ? 'Cancel' : '+ Add teacher'}
        </button>

        {departments.length > 0 && (
          <label className="text-sm text-slate-600 flex items-center gap-2">
            Filter by department
            <select value={filterDept} onChange={(e) => setFilterDept(e.target.value)}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm">
              <option value="">All</option>
              <option value="__none__">Unassigned</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-md">
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <Field id={IDS.fullName} label={LABELS.fullName} error={errors.fullName} required>
            {(p) => <input {...p} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" className={inputClass} />}
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.email} label={`${LABELS.email} (optional)`} error={errors.email}>
              {(p) => <input {...p} type="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.phone} label={`${LABELS.phone} (optional)`} hint={PHONE_HINT} error={errors.phone}>
              {(p) => <input {...p} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />}
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.staffNo} label={LABELS.staffNo} error={errors.staffNo} required>
              {(p) => <input {...p} value={staffNo} onChange={(e) => setStaffNo(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.departmentId} label={`${LABELS.departmentId} (optional)`} error={errors.departmentId}>
              {(p) => (
                <select {...p} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={inputClass}>
                  <option value="">None</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              )}
            </Field>
          </div>
          <Button type="submit" loading={loading} loadingText="Adding…">Add teacher</Button>
        </form>
      )}

      {visibleTeachers.length === 0 ? (
        <p className="text-sm text-slate-500">No teachers yet.</p>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {visibleTeachers.map((t) => (
            <div key={t.id} className="flex items-center justify-between px-5 py-3 gap-3">
              <div className="min-w-0">
                <p className="font-medium text-sm flex items-center gap-2">
                  {t.user.full_name}
                  {t.headOfDepartment && (
                    <Badge variant="departmentHead">Head of {t.headOfDepartment}</Badge>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {t.staff_no} · {t.user.email ?? t.user.phone}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <select
                  value={t.department_id ?? ''}
                  onChange={(e) => handleReassign(t.id, e.target.value)}
                  className="text-xs rounded-md border border-slate-300 px-2 py-1"
                  aria-label={`Department for ${t.user.full_name}`}
                >
                  <option value="">No department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
                <ResendInviteButton userId={t.user.id}
                  onResult={(invite) => setInviteFor({ name: t.user.full_name, invite })} />
                <button onClick={() => handleDeactivate(t.id)}
                  className="text-xs text-slate-400 hover:text-red-600 transition-colors">Deactivate</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
