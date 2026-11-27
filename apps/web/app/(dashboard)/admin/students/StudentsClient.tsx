'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { CreateStudentInput } from '@school-manager/types';
import { useConfirm, useToast } from '@/components/ui/Feedback';

type StudentRow = {
  id: string;
  admission_no: string;
  user: { full_name: string; email: string | null; phone: string | null };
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
  const [tempPassword, setTempPassword] = useState('');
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
    const result = CreateStudentInput.safeParse({
      fullName,
      email: email || undefined,
      phone: phone || undefined,
      admissionNo,
      classId: classId || undefined,
      gender: (gender as 'MALE' | 'FEMALE' | 'OTHER') || undefined,
      birthCertificateNo: birthCertificateNo || undefined,
      nationality: nationality || undefined,
      county: county || undefined,
      subCounty: subCounty || undefined,
    });
    if (!result.success) { setFormError(result.error.issues[0]?.message ?? 'Invalid'); return; }

    setFormLoading(true);
    try {
      const created = await apiFetch<StudentRow & { temporaryPassword: string }>('/students', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      setTempPassword(created.temporaryPassword);
      setStudents((prev) => [...prev, created]);
      setMode('list');
      setFullName(''); setEmail(''); setPhone(''); setAdmissionNo(''); setClassId(''); setGender('');
      setBirthCertificateNo(''); setNationality(''); setCounty(''); setSubCounty('');
      router.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed');
    } finally { setFormLoading(false); }
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!csv.trim()) return;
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
      {/* Temp password from single enrol */}
      {tempPassword && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm">
          <p className="font-medium text-amber-800">Student enrolled — temporary password:</p>
          <p className="mt-1 font-mono text-amber-700">{tempPassword}</p>
          <button onClick={() => setTempPassword('')} className="mt-2 text-xs text-amber-500 underline">Dismiss</button>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex gap-2">
        <button
          onClick={() => setMode(mode === 'single' ? 'list' : 'single')}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            mode === 'single'
              ? 'bg-slate-200 text-slate-800'
              : 'bg-slate-900 text-white hover:bg-slate-700'
          }`}
        >
          {mode === 'single' ? 'Cancel' : '+ Enrol student'}
        </button>
        <button
          onClick={() => { setMode(mode === 'bulk' ? 'list' : 'bulk'); setImportResult(null); setImportError(''); }}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            mode === 'bulk'
              ? 'bg-slate-200 text-slate-800'
              : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          {mode === 'bulk' ? 'Cancel' : '↑ Bulk import CSV'}
        </button>

        <div className="flex items-center gap-1.5 ml-auto">
          <label htmlFor="nemis-export-format" className="sr-only">Export format</label>
          <select
            id="nemis-export-format"
            value={nemisFormat}
            onChange={(e) => setNemisFormat(e.target.value as 'csv' | 'xlsx')}
            className="rounded-md border border-slate-300 px-2 py-2 text-sm"
          >
            <option value="csv">CSV</option>
            <option value="xlsx">XLSX</option>
          </select>
          <button
            onClick={handleNemisExport}
            disabled={nemisExporting}
            title="Downloads active students' NEMIS/KEMIS fields (name, admission no., DOB, gender, county, guardian contact, etc.) for your school only. Field list is a best-effort match — verify against your school's KEMIS account before a real Ministry submission (see docs/audits/nemis-format-verified.md)."
            className="px-4 py-2 rounded-md text-sm font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {nemisExporting ? 'Exporting…' : '↓ Export for NEMIS'}
          </button>
        </div>
      </div>
      {nemisError && <p role="alert" className="text-sm text-red-600">{nemisError}</p>}

      {/* Single enrol form */}
      {mode === 'single' && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-md">
          {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
          <div>
            <label htmlFor="student-full-name" className="block text-sm font-medium text-slate-700">Full name</label>
            <input id="student-full-name" value={fullName} onChange={(e) => setFullName(e.target.value)} required
              aria-label="Full name"
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="student-email" className="block text-sm font-medium text-slate-700">Email</label>
              <input id="student-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                aria-label="Email"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="student-phone" className="block text-sm font-medium text-slate-700">Phone</label>
              <input id="student-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+254..."
                aria-label="Phone"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="student-admission-no" className="block text-sm font-medium text-slate-700">Admission no.</label>
              <input id="student-admission-no" value={admissionNo} onChange={(e) => setAdmissionNo(e.target.value)} required
                aria-label="Admission no."
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="student-gender" className="block text-sm font-medium text-slate-700">Gender</label>
              <select id="student-gender" value={gender} onChange={(e) => setGender(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                <option value="">—</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="student-class" className="block text-sm font-medium text-slate-700">Class</label>
            <select id="student-class" value={classId} onChange={(e) => setClassId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="">— Assign later —</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <p className="text-xs font-medium text-slate-500 mb-2">
              NEMIS details (optional)
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="student-birth-cert" className="block text-sm font-medium text-slate-700">Birth certificate no.</label>
                <input id="student-birth-cert" value={birthCertificateNo} onChange={(e) => setBirthCertificateNo(e.target.value)}
                  aria-label="Birth certificate no."
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="student-nationality" className="block text-sm font-medium text-slate-700">Nationality</label>
                <input id="student-nationality" value={nationality} onChange={(e) => setNationality(e.target.value)}
                  aria-label="Nationality"
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="student-county" className="block text-sm font-medium text-slate-700">County</label>
                <input id="student-county" value={county} onChange={(e) => setCounty(e.target.value)}
                  aria-label="County"
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="student-sub-county" className="block text-sm font-medium text-slate-700">Sub-county</label>
                <input id="student-sub-county" value={subCounty} onChange={(e) => setSubCounty(e.target.value)}
                  aria-label="Sub-county"
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              UPI number and special-needs notes aren&apos;t collected here yet — use the NEMIS export&apos;s notes for how to add them for now.
            </p>
          </div>

          <button type="submit" disabled={formLoading}
            className="bg-slate-900 text-white px-4 py-2 rounded-md text-sm disabled:opacity-50">
            {formLoading ? 'Enrolling…' : 'Enrol student'}
          </button>
        </form>
      )}

      {/* Bulk import form */}
      {mode === 'bulk' && (
        <form onSubmit={handleImport} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-700 mb-1">CSV format</p>
            <pre className="text-xs bg-slate-50 border border-slate-200 rounded px-3 py-2 whitespace-pre-wrap font-mono">
              {SAMPLE_CSV}
            </pre>
            <p className="text-xs text-slate-500 mt-1">
              Required: <span className="font-medium">admissionNo, fullName, className</span>. Optional: gender (MALE/FEMALE/OTHER), dateOfBirth (YYYY-MM-DD).
              <br />Class names must exactly match existing classes. A placeholder login will be generated for each student.
            </p>
          </div>
          <div>
            <label htmlFor="students-bulk-csv" className="block text-xs font-medium text-slate-600 mb-1">Paste CSV</label>
            <textarea
              id="students-bulk-csv"
              aria-label="Paste CSV"
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
              rows={10}
              placeholder={SAMPLE_CSV}
              className="block w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono"
              required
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
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                  <p className="text-xs font-medium text-amber-800 mb-2">Save these temporary credentials before dismissing:</p>
                  <div className="space-y-1">
                    {importResult.rows.filter(r => r.result === 'ok').map((r: any) => (
                      <p key={r.row} className="text-xs font-mono text-amber-700">
                        {r.admissionNo}: {r.tempEmail} / {r.tempPassword}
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
          <button
            type="submit"
            disabled={importing}
            className="bg-slate-900 text-white px-4 py-2 rounded text-sm disabled:opacity-50"
          >
            {importing ? 'Importing…' : 'Import students'}
          </button>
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
