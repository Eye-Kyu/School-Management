'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { SubmitAbsenceRequestInput } from '@school-manager/types';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { useToast } from '@/components/ui/Feedback';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';

type AbsenceRequest = {
  id: string; student_id: string; start_date: string; end_date: string; reason: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED'; denial_reason: string | null; created_at: string;
  student: { admission_no: string; user: { full_name: string } } | null;
};

const STATUS_STYLE: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-700',
  APPROVED: 'bg-emerald-100 text-emerald-700',
  DENIED: 'bg-rose-100 text-rose-700',
};

const LABELS = { studentId: 'Child', startDate: 'From', endDate: 'To', reason: 'Reason' };
const IDS = { studentId: 'absence-child', startDate: 'absence-from', endDate: 'absence-to', reason: 'absence-reason' };
const MIN_REASON = 10;

export default function AbsenceRequestsClient({ students }: { students: { id: string; name: string }[] }) {
  const toast = useToast();
  const [studentId, setStudentId] = useState(students[0]?.id ?? '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const [requests, setRequests] = useState<AbsenceRequest[]>([]);
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    apiFetch<AbsenceRequest[]>('/absence-requests').then(setRequests).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(load, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const payload = { studentId, startDate, endDate, reason: reason.trim() };
    const result = SubmitAbsenceRequestInput.safeParse(payload);
    const next: FieldErrors = result.success ? {} : fieldErrors(result.error, {
      studentId: 'Choose which child the request is for',
      startDate: 'Enter the first day of the absence',
      endDate: 'Enter the last day of the absence',
      reason: `Give a reason of at least ${MIN_REASON} characters`,
    });
    // The shared schema doesn't compare the two dates; the date picker's
    // `min` is only a hint, so check it here.
    if (!next.endDate && startDate && endDate && endDate < startDate) {
      next.endDate = 'The last day cannot be before the first day';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      await apiFetch('/absence-requests', { method: 'POST', body: JSON.stringify(payload) });
      setStartDate(''); setEndDate(''); setReason('');
      toast.success('Absence request sent. The school will review it.');
      load();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not send the request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (students.length === 0) {
    return <p className="text-base sm:text-sm text-slate-600">No linked children found on your account.</p>;
  }

  const reasonLength = reason.trim().length;

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} noValidate className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
        <Field id={IDS.studentId} label={LABELS.studentId} error={errors.studentId} required>
          {(p) => (
            <select {...p} value={studentId} onChange={(e) => setStudentId(e.target.value)} className={inputClass}>
              {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field id={IDS.startDate} label={LABELS.startDate} hint="First day away" error={errors.startDate} required>
            {(p) => <input {...p} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />}
          </Field>
          <Field id={IDS.endDate} label={LABELS.endDate} hint="Last day away" error={errors.endDate} required>
            {(p) => <input {...p} type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />}
          </Field>
        </div>
        <Field
          id={IDS.reason}
          label={LABELS.reason}
          hint={`At least ${MIN_REASON} characters, e.g. "Hospital appointment" (${reasonLength}/${MIN_REASON})`}
          error={errors.reason}
          required
        >
          {(p) => <textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000} className={`${inputClass} resize-none`} />}
        </Field>
        <Button type="submit" loading={submitting} loadingText="Sending…">
          Send request
        </Button>
      </form>

      <div>
        <h2 className="text-base sm:text-sm font-semibold text-slate-700 mb-2">My requests</h2>
        {loading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : requests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-base sm:text-sm text-slate-400">No absence requests yet.</div>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-base sm:text-sm font-medium text-slate-800">{r.student?.user?.full_name ?? 'Child'}</p>
                    <p className="text-xs text-slate-400">{r.start_date} to {r.end_date}</p>
                  </div>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full shrink-0 ${STATUS_STYLE[r.status]}`}>{r.status}</span>
                </div>
                <p className="text-base sm:text-sm text-slate-600">{r.reason}</p>
                {r.status === 'DENIED' && r.denial_reason && <p className="text-xs text-rose-600">Reason: {r.denial_reason}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
