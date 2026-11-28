'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

type ClassOption = { id: string; name: string; grade_level: number };

const LABELS = { classId: 'Class', dateFrom: 'From date', dateTo: 'To date' };
const IDS = { classId: 'att-export-class', dateFrom: 'att-export-from', dateTo: 'att-export-to' };

export default function AttendanceExportClient({ classes }: { classes: ClassOption[] }) {
  const toast = useToast();
  const [classId, setClassId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exporting, setExporting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleExport(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs: FieldErrors = {};
    if (dateFrom && dateTo && dateTo < dateFrom) errs.dateTo = 'The end date cannot be before the start date';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (classId) params.set('classId', classId);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const { csv, filename } = await apiFetch<{ csv: string; filename: string }>(
        `/attendance/export?${params.toString()}`,
      );
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not export. Please try again.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <form onSubmit={handleExport} noValidate className="bg-white border border-slate-200 rounded-lg p-6 max-w-lg space-y-5">
      <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
      <Field id={IDS.classId} label={`${LABELS.classId} (optional)`}>
        {(p) => (
          <select {...p} value={classId} onChange={(e) => setClassId(e.target.value)} className={inputClass}>
            <option value="">All classes</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </Field>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field id={IDS.dateFrom} label={`${LABELS.dateFrom} (optional)`} error={errors.dateFrom}>
          {(p) => <input {...p} type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputClass} />}
        </Field>
        <Field id={IDS.dateTo} label={`${LABELS.dateTo} (optional)`} error={errors.dateTo}>
          {(p) => <input {...p} type="date" min={dateFrom || undefined} value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputClass} />}
        </Field>
      </div>

      <p className="text-sm text-slate-600">
        Leave the filters empty to export every attendance record. Large exports can take a moment.
      </p>

      <Button type="submit" loading={exporting} loadingText="Exporting…">Download CSV</Button>
    </form>
  );
}
