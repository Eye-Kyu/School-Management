'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { CreateTermInput } from '@school-manager/types';
import { useToast } from '@/components/ui/Feedback';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';

type TermRow = { id: string; name: string; start_date: string; end_date: string; is_current: boolean };

const LABELS = { name: 'Name', startDate: 'Start date', endDate: 'End date' };
const IDS = { name: 'term-name', startDate: 'term-start', endDate: 'term-end' };

const formatDate = (d: string) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function TermsClient({ initialTerms }: { initialTerms: TermRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [terms, setTerms] = useState(initialTerms);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const result = CreateTermInput.safeParse({ name, startDate, endDate, isCurrent });
    if (!result.success) {
      setErrors(fieldErrors(result.error, {
        name: 'Enter a name for the term, e.g. Term 1 2027',
        startDate: 'Enter the date the term starts',
        endDate: (issue) => (issue.code === 'custom' ? 'The end date must be after the start date' : 'Enter the date the term ends'),
      }));
      return;
    }
    setErrors({});

    setLoading(true);
    try {
      const created = await apiFetch<TermRow>('/terms', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      setTerms((prev) => {
        const updated = isCurrent ? prev.map((t) => ({ ...t, is_current: false })) : prev;
        return [created, ...updated];
      });
      setShowForm(false); setName(''); setStartDate(''); setEndDate(''); setIsCurrent(false);
      toast.success(`${created.name} created`);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not create the term. Please try again.');
    } finally { setLoading(false); }
  }

  async function handleSetCurrent(id: string) {
    try {
      await apiFetch(`/terms/${id}/set-current`, { method: 'PATCH' });
      setTerms((prev) => prev.map((t) => ({ ...t, is_current: t.id === id })));
      router.refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed'); }
  }

  return (
    <div className="space-y-4">
      <Button
        variant={showForm ? 'secondary' : 'primary'}
        aria-expanded={showForm}
        onClick={() => { setShowForm((v) => !v); setErrors({}); setServerError(null); }}
      >
        {showForm ? 'Cancel' : '+ Add term'}
      </Button>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-md">
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <Field id={IDS.name} label={LABELS.name} error={errors.name} required>
            {(p) => <input {...p} value={name} onChange={(e) => setName(e.target.value)} placeholder="Term 2 2026" className={inputClass} />}
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.startDate} label={LABELS.startDate} error={errors.startDate} required>
              {(p) => <input {...p} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.endDate} label={LABELS.endDate} error={errors.endDate} required>
              {(p) => <input {...p} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />}
            </Field>
          </div>
          <label htmlFor="term-current" className="flex items-center gap-2 text-sm min-h-10">
            <input id="term-current" type="checkbox" checked={isCurrent} onChange={(e) => setIsCurrent(e.target.checked)}
              className="w-4 h-4 rounded" />
            Set as current term
          </label>
          <Button type="submit" loading={loading} loadingText="Creating…">Create term</Button>
        </form>
      )}

      {terms.length === 0 ? (
        <p className="text-sm text-slate-600">No terms yet.</p>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {terms.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-4 px-5 py-3">
              <div>
                <p className="font-medium text-sm flex items-center gap-2">
                  {t.name}
                  {t.is_current && (
                    <span className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded">current</span>
                  )}
                </p>
                <p className="text-xs text-slate-600">
                  {formatDate(t.start_date)} to {formatDate(t.end_date)}
                </p>
              </div>
              {!t.is_current && (
                <Button variant="ghost" size="sm" onClick={() => handleSetCurrent(t.id)}>
                  Set current
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
