'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { CreateStudentInput } from '@school-manager/types';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';
import { todayLocalIso as todayIso } from '@/lib/forms/localDateTime';
import { normalizePhone, PHONE_HINT } from '@/lib/forms/phone';
import { InviteNotice, ResendInviteButton, type InviteResult } from '@/components/admin/InviteNotice';

const LABELS = {
  fullName: 'Full name', email: 'Email', phone: 'Phone', admissionNo: 'Admission number',
  gender: 'Gender', dateOfBirth: 'Date of birth', classId: 'Class',
  birthCertificateNo: 'Birth certificate number', nationality: 'Nationality', county: 'County', subCounty: 'Sub-county',
};
const IDS = {
  fullName: 'student-full-name', email: 'student-email', phone: 'student-phone', admissionNo: 'student-admission-no',
  gender: 'student-gender', dateOfBirth: 'student-dob', classId: 'student-class',
  birthCertificateNo: 'student-birth-cert', nationality: 'student-nationality', county: 'student-county', subCounty: 'student-sub-county',
};

type StudentRow = {
  id: string;
  admission_no: string;
  user: { id: string; full_name: string; email: string | null; phone: string | null };
  class: { id: string; name: string } | null;
};
type ClassOption = { id: string; name: string; grade_level: number };

const SAMPLE_CSV = `admissionNo,fullName,className,gender,dateOfBirth
ADM010,John Kamau,Grade 5 Blue,MALE,2014-03-15
ADM011,Jane Wanjiku,Grade 5 Blue,FEMALE,`;

export default function StudentsClient({
  initialStudents,
  classes,
}: {
  initialStudents: StudentRow[];
  classes: ClassOption[];
}) {
  const router = useRouter();
  const [students, setStudents] = useState(initialStudents);
  const [mode, setMode] = useState<'list' | 'single' | 'bulk'>('list');

  // Single enrol form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [admissionNo, setAdmissionNo] = useState('');
  const [classId, setClassId] = useState('');
  const [gender, setGender] = useState('');
  const [birthCertificateNo, setBirthCertificateNo] = useState('');
  const [nationality, setNationality] = useState('');
  const [county, setCounty] = useState('');
  const [subCounty, setSubCounty] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [inviteFor, setInviteFor] = useState<{ name: string; invite: InviteResult | null } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [formLoading, setFormLoading] = useState(false);

  // Bulk import state
  const [csv, setCsv] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; failed: number; rows: any[] } | null>(null);
  const [importError, setImportError] = useState('');

  // NEMIS export state
  const [nemisFormat, setNemisFormat] = useState<'csv' | 'xlsx'>('csv');
  const [nemisExporting, setNemisExporting] = useState(false);
  const [nemisError, setNemisError] = useState('');

  async function handleNemisExport() {
    setNemisExporting(true);
    setNemisError('');
    try {
      const res = await apiFetch<{ data: string; filename: string; format: 'csv' | 'xlsx' }>(
        `/students/nemis-export?format=${nemisFormat}`,
      );
      const blob = res.format === 'xlsx'
        ? new Blob([Uint8Array.from(atob(res.data), (c) => c.charCodeAt(0))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
        : new Blob([res.data], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = res.filename; a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setNemisError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setNemisExporting(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const opt = (v: string) => v.trim() || undefined;
    const result = CreateStudentInput.safeParse({
      fullName: fullName.trim(),
      email: opt(email),
      phone: normalizePhone(phone) || undefined,
      admissionNo: admissionNo.trim(),
      classId: classId || undefined,
      gender: (gender as 'MALE' | 'FEMALE' | 'OTHER') || undefined,
      dateOfBirth: dateOfBirth || undefined,
      birthCertificateNo: opt(birthCertificateNo),
      nationality: opt(nationality),
      county: opt(county),
      subCounty: opt(subCounty),
    });
    const errs = result.success ? {} : fieldErrors(result.error, {
      fullName: 'Enter the student’s full name (at least 2 characters)',
      email: 'Enter a valid email address, e.g. name@school.ac.ke',
      phone: `Enter a valid phone number, ${PHONE_HINT}`,
      admissionNo: 'Enter the admission number',
      dateOfBirth: 'Enter the date of birth as a full date',
    });
    if (dateOfBirth && dateOfBirth > todayIso()) errs.dateOfBirth = 'Date of birth cannot be in the future';
    if (!result.success || Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});

    setFormLoading(true);
    try {
      const created = await apiFetch<{ id: string; admission_no: string; user_id: string; invite: InviteResult | null }>('/students', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      setInviteFor({ name: result.data.fullName, invite: created.invite });
      // The API returns the students row only; fill in user/class from the form.
      const cls = classes.find((c) => c.id === result.data.classId);
      setStudents((prev) => [...prev, {
        id: created.id,
        admission_no: created.admission_no,
        user: { id: created.user_id, full_name: result.data.fullName, email: result.data.email ?? null, phone: result.data.phone ?? null },
        class: cls ? { id: cls.id, name: cls.name } : null,
      }]);
      setMode('list');
      setFullName(''); setEmail(''); setPhone(''); setAdmissionNo(''); setClassId(''); setGender('');
      setDateOfBirth(''); setBirthCertificateNo(''); setNationality(''); setCounty(''); setSubCounty('');
      toast.success(`${result.data.fullName} enrolled`);
      router.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not enrol the student. Please try again.');
    } finally { setFormLoading(false); }
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!csv.trim()) { setImportError('Paste the CSV rows to import first.'); return; }
    setImporting(true);
    setImportError('');
    setImportResult(null);
    try {
      const res = await apiFetch<{ imported: number; failed: number; rows: any[] }>(
        '/students/import',
        { method: 'POST', body: JSON.stringify({ csv }) },
      );
      setImportResult(res);
      if (res.imported > 0) { router.refresh(); setCsv(''); }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
    } finally { setImporting(false); }
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleDeactivate(id: string) {
    if (!(await confirm({ title: 'Remove this student from the school?', confirmLabel: 'Remove', tone: 'danger' }))) return;
    try {
      await apiFetch(`/students/${id}`, { method: 'DELETE' });
      setStudents((prev) => prev.filter((s) => s.id !== id));
      router.refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed'); }
  }

  return (
    <div className="space-y-4">
      {inviteFor && (
        <InviteNotice name={inviteFor.name} invite={inviteFor.invite} onDismiss={() => setInviteFor(null)} />
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap gap-2">
        <Button
          variant={mode === 'single' ? 'secondary' : 'primary'}
          aria-expanded={mode === 'single'}
          onClick={() => { setMode(mode === 'single' ? 'list' : 'single'); setErrors({}); setFormError(''); }}
        >
          {mode === 'single' ? 'Cancel' : 'Enrol student'}
        </Button>
        <Button
          variant="secondary"
          aria-expanded={mode === 'bulk'}
          onClick={() => { setMode(mode === 'bulk' ? 'list' : 'bulk'); setImportResult(null); setImportError(''); }}
        >
          {mode === 'bulk' ? 'Cancel' : 'Bulk import (CSV)'}
        </Button>

        <div className="flex items-center gap-1.5 sm:ml-auto">
          <label htmlFor="nemis-export-format" className="sr-only">Export format</label>
          <select
            id="nemis-export-format"
            value={nemisFormat}
            onChange={(e) => setNemisFormat(e.target.value as 'csv' | 'xlsx')}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-2 text-base sm:text-sm"
          >
            <option value="csv">CSV</option>
            <option value="xlsx">XLSX</option>
          </select>
          <Button
            variant="secondary"
            onClick={handleNemisExport}
            loading={nemisExporting}
            loadingText="Exporting…"
            aria-describedby="nemis-export-note"
          >
            Export for NEMIS
          </Button>
        </div>
      </div>
      {/* Was a hover-only title tooltip, which phones and keyboards never see. */}
      <p id="nemis-export-note" className="text-sm text-slate-600">
        The NEMIS export covers active students in your school only. Its columns are a best-effort match,
        so check them against your KEMIS account before a Ministry submission.
      </p>
      {nemisError && <p role="alert" className="text-sm text-red-600">{nemisError}</p>}

      {/* Single enrol form */}
      {mode === 'single' && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-xl">
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={formError || null} />
          <Field id={IDS.fullName} label={LABELS.fullName} error={errors.fullName} required>
            {(p) => <input {...p} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" className={inputClass} />}
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.admissionNo} label={LABELS.admissionNo} error={errors.admissionNo} required>
              {(p) => <input {...p} value={admissionNo} onChange={(e) => setAdmissionNo(e.target.value)} autoCapitalize="characters" spellCheck={false} className={inputClass} />}
            </Field>
            <Field id={IDS.classId} label={`${LABELS.classId} (optional)`} error={errors.classId}>
              {(p) => (
                <select {...p} value={classId} onChange={(e) => setClassId(e.target.value)} className={inputClass}>
                  <option value="">Assign later</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.gender} label={`${LABELS.gender} (optional)`} error={errors.gender}>
              {(p) => (
                <select {...p} value={gender} onChange={(e) => setGender(e.target.value)} className={inputClass}>
                  <option value="">Not given</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              )}
            </Field>
            <Field id={IDS.dateOfBirth} label={`${LABELS.dateOfBirth} (optional)`} error={errors.dateOfBirth}>
              {(p) => <input {...p} type="date" max={todayIso()} value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className={inputClass} />}
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.email} label={`${LABELS.email} (optional)`} error={errors.email}>
              {(p) => <input {...p} type="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.phone} label={`${LABELS.phone} (optional)`} hint={PHONE_HINT} error={errors.phone}>
              {(p) => <input {...p} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />}
            </Field>
          </div>

          <fieldset className="border-t border-slate-200 pt-4 space-y-3">
            <legend className="text-sm font-medium text-slate-700 pr-2">NEMIS details (optional)</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field id={IDS.birthCertificateNo} label={LABELS.birthCertificateNo} error={errors.birthCertificateNo}>
                {(p) => <input {...p} value={birthCertificateNo} onChange={(e) => setBirthCertificateNo(e.target.value)} spellCheck={false} className={inputClass} />}
              </Field>
              <Field id={IDS.nationality} label={LABELS.nationality} error={errors.nationality}>
                {(p) => <input {...p} value={nationality} onChange={(e) => setNationality(e.target.value)} placeholder="Kenyan" className={inputClass} />}
              </Field>
              <Field id={IDS.county} label={LABELS.county} error={errors.county}>
                {(p) => <input {...p} value={county} onChange={(e) => setCounty(e.target.value)} className={inputClass} />}
              </Field>
              <Field id={IDS.subCounty} label={LABELS.subCounty} error={errors.subCounty}>
                {(p) => <input {...p} value={subCounty} onChange={(e) => setSubCounty(e.target.value)} className={inputClass} />}
              </Field>
            </div>
            <p className="text-sm text-slate-600">
              UPI number and special-needs notes aren&apos;t collected here yet. The NEMIS export&apos;s notes explain how to add them for now.
            </p>
          </fieldset>

          <Button type="submit" loading={formLoading} loadingText="Enrolling…">Enrol student</Button>
        </form>
      )}

      {/* Bulk import form */}
      {mode === 'bulk' && (
        <form onSubmit={handleImport} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-700 mb-1">CSV format</p>
            <pre className="text-xs bg-slate-50 border border-slate-200 rounded px-3 py-2 whitespace-pre-wrap font-mono">
              {SAMPLE_CSV}
            </pre>
            <p className="text-xs text-slate-500 mt-1">
              Required: <span className="font-medium">admissionNo, fullName, className</span>. Optional: gender (MALE/FEMALE/OTHER), dateOfBirth (YYYY-MM-DD).
              <br />Class names must exactly match existing classes. A sign-in ID is generated for each student; their guardian sets the password.
            </p>
          </div>
          <div>
            <label htmlFor="students-bulk-csv" className="block text-sm font-medium text-slate-800 mb-1">Paste CSV</label>
            <textarea
              id="students-bulk-csv"
              aria-label="Paste CSV"
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
              rows={10}
              placeholder={SAMPLE_CSV}
              className={`${inputClass} font-mono`}
              aria-invalid={importError && !csv.trim() ? true : undefined}
            />
          </div>
          {importError && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded px-3 py-2">{importError}</p>}
          {importResult && (
            <div className="space-y-2">
              <p className={importResult.imported > 0 ? 'text-sm text-emerald-700 font-medium' : 'text-sm text-slate-500'}>
                {importResult.imported} student{importResult.imported !== 1 ? 's' : ''} imported
                {importResult.failed > 0 ? `, ${importResult.failed} failed` : ''}
              </p>
              {importResult.rows.some(r => r.result === 'ok') && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <p className="text-sm text-slate-700 mb-2">
                    Each student&apos;s set-up link goes to their parent or guardian when you add one on the
                    Parents page. Their sign-in IDs:
                  </p>
                  <div className="space-y-1">
                    {importResult.rows.filter(r => r.result === 'ok').map((r: any) => (
                      <p key={r.row} className="text-xs font-mono text-slate-700 break-all">
                        {r.admissionNo}: {r.loginId}
                      </p>
                    ))}
                  </div>
                </div>
              )}
              {importResult.failed > 0 && (
                <div className="space-y-1">
                  {importResult.rows.filter(r => r.result === 'error').map((r: any) => (
                    <p key={r.row} className="text-xs text-rose-600">Row {r.row}: {r.message}</p>
                  ))}
                </div>
              )}
            </div>
          )}
          <Button type="submit" loading={importing} loadingText="Importing…">Import students</Button>
        </form>
      )}

      {/* Students list */}
      {students.length === 0 ? (
        <p className="text-sm text-slate-500">No students enrolled yet.</p>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {students.map((s) => (
            <div key={s.id} className="flex items-center justify-between px-5 py-3">
              <div>
                <p className="font-medium text-sm">{s.user.full_name}</p>
                <p className="text-xs text-slate-500">
                  {s.admission_no}{s.class ? ` · ${s.class.name}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href={`/students/${s.id}/360`}
                  className="text-xs text-violet-600 hover:text-violet-800 transition-colors"
                >
                  View 360
                </Link>
                <Link
                  href={`/report-card/${s.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-violet-600 hover:text-violet-800 transition-colors"
                >
                  Report Card
                </Link>
                <ResendInviteButton userId={s.user.id}
                  onResult={(invite) => setInviteFor({ name: s.user.full_name, invite })} />
                <button onClick={() => handleDeactivate(s.id)}
                  className="text-xs text-slate-500 hover:text-red-600 transition-colors">Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
