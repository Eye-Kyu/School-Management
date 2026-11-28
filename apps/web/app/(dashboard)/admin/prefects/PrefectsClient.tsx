'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { usePrompt, useToast } from '@/components/ui/Feedback';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

type ClassPrefectRow = {
  id: string; class_id: string; student_id: string; term_id: string | null; assigned_at: string;
  student: { admission_no: string; user: { full_name: string } };
};
type ClassRow = { id: string; name: string; grade_level: number; prefect: ClassPrefectRow | null };
type SchoolPrefectRow = {
  id: string; student_id: string; role_title: string; term_id: string | null;
  assigned_at: string; revoked_at: string | null; revocation_reason: string | null;
  student: { admission_no: string; user: { full_name: string } };
};
type StudentOption = { id: string; admission_no: string; current_class_id: string | null; user: { full_name: string } };

const LABELS = { roleTitle: 'Role title', studentId: 'Student' };
const IDS = { roleTitle: 'prefect-role', studentId: 'prefect-student' };
const MAX_MATCHES = 20;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function PrefectsClient({
  initialClassRows, initialSchoolPrefects, students,
}: {
  initialClassRows: ClassRow[]; initialSchoolPrefects: SchoolPrefectRow[]; students: StudentOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const prompt = usePrompt();
  const [tab, setTab] = useState<'class' | 'school'>('class');
  const [classRows, setClassRows] = useState(initialClassRows);
  const [schoolPrefects, setSchoolPrefects] = useState(initialSchoolPrefects.filter((p) => !p.revoked_at));

  const [showAssignForm, setShowAssignForm] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const selectedStudent = students.find((s) => s.id === selectedStudentId) ?? null;
  const q = studentQuery.trim().toLowerCase();
  const filteredStudents = q
    ? students.filter((s) => s.user.full_name.toLowerCase().includes(q) || s.admission_no.toLowerCase().includes(q)).slice(0, MAX_MATCHES)
    : [];

  // Was window.prompt, where Cancel still went ahead and revoked.
  async function askReason(title: string) {
    return prompt({
      title,
      body: 'The student loses the role straight away.',
      label: 'Reason (optional)',
      confirmLabel: 'Revoke',
      tone: 'danger',
      maxLength: 500,
    });
  }

  async function revokeClassPrefect(row: ClassRow) {
    if (!row.prefect) return;
    const reason = await askReason(`Revoke ${row.prefect.student.user.full_name} as ${row.name} Class Prefect?`);
    if (reason === null) return;
    try {
      await apiFetch(`/prefects/class/${row.prefect.id}/revoke`, { method: 'POST', body: JSON.stringify({ reason: reason || undefined }) });
      setClassRows((prev) => prev.map((c) => (c.id === row.id ? { ...c, prefect: null } : c)));
      toast.success('Class Prefect revoked');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not revoke the Class Prefect');
    }
  }

  async function revokeSchoolPrefect(row: SchoolPrefectRow) {
    const reason = await askReason(`Revoke ${row.student.user.full_name} as ${row.role_title}?`);
    if (reason === null) return;
    try {
      await apiFetch(`/prefects/school/${row.id}/revoke`, { method: 'POST', body: JSON.stringify({ reason: reason || undefined }) });
      setSchoolPrefects((prev) => prev.filter((p) => p.id !== row.id));
      toast.success(`${row.role_title} revoked`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not revoke the School Prefect');
    }
  }

  function resetAssignForm() {
    setStudentQuery(''); setSelectedStudentId(''); setRoleTitle(''); setErrors({}); setServerError(null);
  }

  async function assignSchoolPrefect(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs: FieldErrors = {};
    if (!roleTitle.trim()) errs.roleTitle = 'Enter the role, e.g. Head Girl';
    if (!selectedStudentId) {
      errs.studentId = q ? 'Choose a student from the list' : 'Search for the student, then choose them from the list';
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setAssigning(true);
    try {
      const created = await apiFetch<SchoolPrefectRow>('/prefects/school', {
        method: 'POST',
        body: JSON.stringify({ studentId: selectedStudentId, roleTitle: roleTitle.trim(), termId: null }),
      });
      setSchoolPrefects((prev) => [created, ...prev]);
      toast.success(`${selectedStudent?.user.full_name ?? 'Student'} is now ${roleTitle.trim()}`);
      setShowAssignForm(false);
      resetAssignForm();
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not assign the prefect. Please try again.');
    } finally {
      setAssigning(false);
    }
  }

  const tabClass = (active: boolean) =>
    `min-h-10 px-4 text-sm font-medium border-b-2 -mb-px ${active ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`;

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Prefect type" className="flex gap-2 border-b border-slate-200">
        <button role="tab" id="tab-class" aria-selected={tab === 'class'} aria-controls="panel-class" onClick={() => setTab('class')} className={tabClass(tab === 'class')}>
          Class Prefects
        </button>
        <button role="tab" id="tab-school" aria-selected={tab === 'school'} aria-controls="panel-school" onClick={() => setTab('school')} className={tabClass(tab === 'school')}>
          School Prefects
        </button>
      </div>

      {tab === 'class' && (
        <div role="tabpanel" id="panel-class" aria-labelledby="tab-class">
          <p className="text-sm text-slate-600 mb-3">
            Class Teachers assign Class Prefects from their register page. You can view and revoke them here.
          </p>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {classRows.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-sm text-slate-800">{c.name}</p>
                  {c.prefect ? (
                    <p className="text-sm text-slate-600">
                      {c.prefect.student.user.full_name} · since {formatDate(c.prefect.assigned_at)}
                    </p>
                  ) : (
                    <p className="text-sm text-slate-500">No Class Prefect</p>
                  )}
                </div>
                {c.prefect && (
                  <button
                    onClick={() => revokeClassPrefect(c)}
                    aria-label={`Revoke ${c.prefect.student.user.full_name}, ${c.name}`}
                    className="min-h-9 px-2 rounded-lg text-sm text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors shrink-0"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'school' && (
        <div role="tabpanel" id="panel-school" aria-labelledby="tab-school" className="space-y-4">
          <Button
            variant={showAssignForm ? 'secondary' : 'primary'}
            aria-expanded={showAssignForm}
            onClick={() => { setShowAssignForm((v) => !v); resetAssignForm(); }}
          >
            {showAssignForm ? 'Cancel' : 'Assign School Prefect'}
          </Button>

          {showAssignForm && (
            <form onSubmit={assignSchoolPrefect} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-md">
              <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
              <Field id={IDS.roleTitle} label={LABELS.roleTitle} error={errors.roleTitle} required>
                {(p) => <input {...p} value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="Head Girl, Games Captain…" maxLength={100} className={inputClass} />}
              </Field>

              {selectedStudent ? (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-800">{LABELS.studentId}</p>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 pl-3 pr-1 min-h-10">
                    <span className="text-sm text-slate-900">
                      {selectedStudent.user.full_name} <span className="text-slate-600">({selectedStudent.admission_no})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => { setSelectedStudentId(''); setTimeout(() => document.getElementById(IDS.studentId)?.focus(), 0); }}
                      aria-label={`Change student (${selectedStudent.user.full_name})`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Field id={IDS.studentId} label={LABELS.studentId} hint="Search by name or admission number, then choose." error={errors.studentId} required>
                    {(p) => (
                      <input
                        {...p}
                        type="search"
                        value={studentQuery}
                        onChange={(e) => setStudentQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && q) {
                            e.preventDefault();
                            if (filteredStudents.length === 1) { setSelectedStudentId(filteredStudents[0]!.id); setStudentQuery(''); }
                          }
                        }}
                        autoComplete="off"
                        aria-controls="prefect-student-matches"
                        className={inputClass}
                      />
                    )}
                  </Field>
                  {q && (
                    <ul id="prefect-student-matches" aria-label="Matching students" className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                      {filteredStudents.length === 0 ? (
                        <li className="px-3 py-2 text-sm text-slate-600">No student matches “{studentQuery.trim()}”.</li>
                      ) : filteredStudents.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() => { setSelectedStudentId(s.id); setStudentQuery(''); setErrors(({ studentId: _, ...rest }) => rest); }}
                            className="w-full min-h-10 flex items-center justify-between gap-3 px-3 py-2 text-left text-base sm:text-sm hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none"
                          >
                            <span className="text-slate-900">{s.user.full_name}</span>
                            <span className="text-slate-600 tabular-nums">{s.admission_no}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <Button type="submit" loading={assigning} loadingText="Assigning…">Assign</Button>
            </form>
          )}

          {schoolPrefects.length === 0 ? (
            <p className="text-sm text-slate-600">No active School Prefects.</p>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
              {schoolPrefects.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-slate-800">{p.role_title}</p>
                    <p className="text-sm text-slate-600">{p.student.user.full_name} ({p.student.admission_no}) · since {formatDate(p.assigned_at)}</p>
                  </div>
                  <button
                    onClick={() => revokeSchoolPrefect(p)}
                    aria-label={`Revoke ${p.student.user.full_name}, ${p.role_title}`}
                    className="min-h-9 px-2 rounded-lg text-sm text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors shrink-0"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
