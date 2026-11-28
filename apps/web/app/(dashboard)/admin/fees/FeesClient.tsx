'use client';

import { Fragment, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { PAYMENT_METHODS, RecordPaymentInput } from '@school-manager/types';
import posthog from 'posthog-js';
import { TableScroll } from '@/components/ui/TableScroll';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';
import { todayLocalIso } from '@/lib/forms/localDateTime';
import { normalizeAmount } from '@/lib/forms/money';

const PAY_LABELS = { amount: 'Amount', paymentMethod: 'Method', referenceNo: 'Reference number', paidDate: 'Date paid', notes: 'Notes' };
const PAY_IDS = { amount: 'pay-amount', paymentMethod: 'pay-method', referenceNo: 'pay-ref', paidDate: 'pay-date', notes: 'pay-notes' };

const money = (n: number) => n.toLocaleString('en-KE', { maximumFractionDigits: 2 });
const formatDay = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

type Balance = {
  id: string;
  amount_due: number;
  amount_paid: number;
  currency: string;
  notes: string | null;
  as_of_date: string;
  student: { admission_no: string; user: { full_name: string } };
  term: { name: string } | null;
};

type PaymentRecord = {
  id: string;
  amount: number;
  payment_method: string;
  reference_no: string | null;
  paid_date: string;
  notes: string | null;
  created_at: string;
  recorded_by: { full_name: string } | null;
};

const SAMPLE_CSV = `admissionNo,amountDue,amountPaid,termName,notes
ADM001,12500,5000,Term 1 2026,
ADM002,8000,0,,School bus`;

const METHOD_LABEL: Record<string, string> = {
  cash: 'Cash', bank_transfer: 'Bank Transfer', mpesa: 'M-Pesa', cheque: 'Cheque', other: 'Other',
};

export default function FeesClient({ balances }: { balances: Balance[] }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();

  // Import state
  const [showImport, setShowImport] = useState(false);
  const [csv, setCsv] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; failed: number; rows: any[] } | null>(null);
  const [importError, setImportError] = useState('');

  // Per-row payment recording state
  const [paymentRow, setPaymentRow] = useState<string | null>(null); // balanceId being edited
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<string>('cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [paidDate, setPaidDate] = useState(todayLocalIso);
  const [paymentNotes, setPaymentNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [payErrors, setPayErrors] = useState<FieldErrors>({});

  // Per-row history state
  const [historyRow, setHistoryRow] = useState<string | null>(null);
  const [history, setHistory] = useState<PaymentRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!csv.trim()) { setImportError('Paste the CSV rows to import first.'); return; }
    setImporting(true);
    setImportError('');
    setImportResult(null);
    try {
      const res = await apiFetch<{ imported: number; failed: number; rows: any[] }>(
        '/fees/import',
        { method: 'POST', body: JSON.stringify({ csv }) },
      );
      setImportResult(res);
      if (res.imported > 0) {
        posthog.capture('fees_csv_imported', { imported_count: res.imported, failed_count: res.failed });
        router.refresh(); setCsv('');
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  function openPaymentForm(balanceId: string) {
    setPaymentRow(balanceId);
    setAmount('');
    setMethod('cash');
    setReferenceNo('');
    setPaidDate(todayLocalIso());
    setPaymentNotes('');
    setPaymentError('');
    setPayErrors({});
    setHistoryRow(null);
  }

  async function handleRecordPayment(e: React.FormEvent, b: Balance) {
    e.preventDefault();
    setPaymentError('');
    const amt = normalizeAmount(amount);
    const result = RecordPaymentInput.safeParse({
      feeBalanceId: b.id,
      amount: amt,
      paymentMethod: method,
      referenceNo: referenceNo.trim() || undefined,
      paidDate,
      notes: paymentNotes.trim() || undefined,
    });
    const errs: FieldErrors = result.success ? {} : fieldErrors(result.error, {
      amount: amt ? 'Enter the amount in shillings, e.g. 5000 or 5,000.50' : 'Enter the amount paid',
      paidDate: 'Enter the date it was paid',
      referenceNo: 'Keep the reference under 100 characters',
      notes: 'Keep the notes under 500 characters',
    });
    if (!errs.amount && result.success && Number(amt) <= 0) errs.amount = 'The amount must be more than 0';
    if (!errs.paidDate && paidDate > todayLocalIso()) errs.paidDate = 'The date paid cannot be in the future';
    if ((method === 'mpesa' || method === 'bank_transfer' || method === 'cheque') && !referenceNo.trim()) {
      errs.referenceNo = method === 'mpesa' ? 'Enter the M-Pesa code, e.g. QFJ7X3K2' : 'Enter the reference number';
    }
    setPayErrors(errs);
    if (!result.success || Object.keys(errs).length) return;

    const outstanding = Number(b.amount_due) - Number(b.amount_paid);
    if (Number(amt) > outstanding && !(await confirm({
      title: `Record more than the outstanding ${b.currency} ${money(Math.max(outstanding, 0))}?`,
      body: `${b.student?.user?.full_name ?? 'This student'} would be ${b.currency} ${money(Number(amt) - outstanding)} in credit. Check the amount before recording.`,
      confirmLabel: 'Record anyway',
    }))) return;

    setSavingPayment(true);
    try {
      await apiFetch('/fees/payments', { method: 'POST', body: JSON.stringify(result.data) });
      posthog.capture('fee_payment_recorded', { payment_method: method });
      toast.success(`${b.currency} ${money(Number(amt))} recorded for ${b.student?.user?.full_name ?? 'student'}`);
      setPaymentRow(null);
      router.refresh();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Could not record the payment. Please try again.');
    } finally {
      setSavingPayment(false);
    }
  }

  async function toggleHistory(balanceId: string) {
    if (historyRow === balanceId) { setHistoryRow(null); return; }
    setHistoryRow(balanceId);
    setPaymentRow(null);
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const data = await apiFetch<PaymentRecord[]>(`/fees/${balanceId}/payments`);
      setHistory(data);
    } catch (err) {
      // Was shown as "No payments recorded yet", which is wrong about money.
      setHistory([]);
      setHistoryError(err instanceof Error ? err.message : 'unknown error');
    } finally {
      setLoadingHistory(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Import section */}
      <div>
        <Button
          variant={showImport ? 'secondary' : 'primary'}
          aria-expanded={showImport}
          onClick={() => { setShowImport((v) => !v); setImportResult(null); setImportError(''); }}
        >
          {showImport ? 'Cancel' : 'Import CSV'}
        </Button>
      </div>

      {showImport && (
        <form onSubmit={handleImport} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-2xl">
          <div>
            <p className="text-sm font-medium mb-1">CSV format</p>
            <pre className="text-xs bg-slate-50 border border-slate-200 rounded px-3 py-2 whitespace-pre-wrap">
              {SAMPLE_CSV}
            </pre>
            <p className="text-sm text-slate-600 mt-1">
              Required: admissionNo, amountDue. Optional: amountPaid (default 0), termName, notes.
            </p>
          </div>
          <div>
            <label htmlFor="fees-csv" className="block text-sm font-medium text-slate-800 mb-1">Paste CSV</label>
            <textarea
              id="fees-csv"
              aria-label="Paste CSV"
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
              rows={10}
              placeholder={SAMPLE_CSV}
              className={`${inputClass} font-mono`}
            />
          </div>
          {importError && <p role="alert" className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{importError}</p>}
          {importResult && (
            <div className="text-sm">
              <p role="status" className="text-emerald-800">Imported {importResult.imported} row{importResult.imported !== 1 ? 's' : ''}.</p>
              {importResult.failed > 0 && (
                <div className="mt-2 space-y-1">
                  {importResult.rows.filter((r) => r.result === 'error').map((r) => (
                    <p key={r.row} className="text-red-600 text-xs">Row {r.row}: {r.message}</p>
                  ))}
                </div>
              )}
            </div>
          )}
          <Button type="submit" loading={importing} loadingText="Importing…">Import</Button>
        </form>
      )}

      {/* Balances table */}
      {balances.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-10 text-center text-sm text-slate-600">
          No fee balances yet. Import a CSV to get started.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <TableScroll label="Fee balances">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Student</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Adm No</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Term</th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Amount Due</th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Amount Paid</th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Outstanding</th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {balances.map((b) => {
                  const outstanding = Number(b.amount_due) - Number(b.amount_paid);
                  const isPaymentOpen = paymentRow === b.id;
                  const isHistoryOpen = historyRow === b.id;
                  return (
                    <Fragment key={b.id}>
                      <tr className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium">{b.student?.user?.full_name}</td>
                        <td className="px-4 py-2.5 text-slate-500 text-xs">{b.student?.admission_no}</td>
                        <td className="px-4 py-2.5 text-slate-500">{b.term?.name ?? '—'}</td>
                        <td className="px-4 py-2.5 text-right">{b.currency} {Number(b.amount_due).toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right">{b.currency} {Number(b.amount_paid).toLocaleString()}</td>
                        <td className={`px-4 py-2.5 text-right font-medium ${outstanding > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {b.currency} {outstanding.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => isPaymentOpen ? setPaymentRow(null) : openPaymentForm(b.id)}
                              aria-expanded={isPaymentOpen}
                              aria-label={isPaymentOpen ? 'Cancel payment' : `Record payment for ${b.student?.user?.full_name ?? 'student'}`}
                              className="min-h-9 text-xs px-3 rounded-lg border border-slate-300 hover:bg-slate-50"
                            >
                              {isPaymentOpen ? 'Cancel' : 'Record payment'}
                            </button>
                            <button
                              onClick={() => toggleHistory(b.id)}
                              aria-expanded={isHistoryOpen}
                              aria-label={`${isHistoryOpen ? 'Hide' : 'Show'} payment history for ${b.student?.user?.full_name ?? 'student'}`}
                              className="min-h-9 text-xs px-3 rounded-lg border border-slate-300 hover:bg-slate-50"
                            >
                              {isHistoryOpen ? 'Hide' : 'History'}
                            </button>
                          </div>
                        </td>
                      </tr>
  
                      {/* Record payment inline form */}
                      {isPaymentOpen && (
                        <tr>
                          <td colSpan={7} className="px-4 py-4 bg-slate-50 border-b border-slate-100">
                            <form onSubmit={(e) => handleRecordPayment(e, b)} noValidate className="space-y-3 max-w-3xl">
                              <ErrorSummary errors={payErrors} labels={PAY_LABELS} ids={PAY_IDS} message={paymentError || null} />
                              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                                <Field id={PAY_IDS.amount} label={`${PAY_LABELS.amount} (${b.currency})`} hint={outstanding > 0 ? `Outstanding: ${money(outstanding)}` : undefined} error={payErrors.amount} required>
                                  {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this row's form */}
                                  {(p) => <input {...p} autoFocus type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="5,000" className={inputClass} />}
                                </Field>
                                <Field id={PAY_IDS.paymentMethod} label={PAY_LABELS.paymentMethod}>
                                  {(p) => (
                                    <select {...p} value={method} onChange={(e) => setMethod(e.target.value)} className={inputClass}>
                                      {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
                                    </select>
                                  )}
                                </Field>
                                <Field id={PAY_IDS.referenceNo} label={method === 'cash' || method === 'other' ? `${PAY_LABELS.referenceNo} (optional)` : PAY_LABELS.referenceNo} error={payErrors.referenceNo} required={!(method === 'cash' || method === 'other')}>
                                  {(p) => <input {...p} value={referenceNo} onChange={(e) => setReferenceNo(e.target.value.toUpperCase())} autoCapitalize="characters" spellCheck={false} placeholder={method === 'mpesa' ? 'e.g. QFJ7X3K2' : undefined} maxLength={100} className={inputClass} />}
                                </Field>
                                <Field id={PAY_IDS.paidDate} label={PAY_LABELS.paidDate} error={payErrors.paidDate} required>
                                  {(p) => <input {...p} type="date" max={todayLocalIso()} value={paidDate} onChange={(e) => setPaidDate(e.target.value)} className={inputClass} />}
                                </Field>
                                <Field id={PAY_IDS.notes} label={`${PAY_LABELS.notes} (optional)`} error={payErrors.notes}>
                                  {(p) => <input {...p} value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} maxLength={500} className={inputClass} />}
                                </Field>
                              </div>
                              <Button type="submit" loading={savingPayment} loadingText="Saving…">Record payment</Button>
                            </form>
                          </td>
                        </tr>
                      )}
  
                      {/* Payment history */}
                      {isHistoryOpen && (
                        <tr>
                          <td colSpan={7} className="px-4 py-3 bg-slate-50 border-b border-slate-100">
                            {loadingHistory ? (
                              <p className="text-sm text-slate-600">Loading…</p>
                            ) : historyError ? (
                              <p role="alert" className="text-sm text-rose-700">Could not load the payment history ({historyError}). Close and try again.</p>
                            ) : history.length === 0 ? (
                              <p className="text-sm text-slate-600">No payments recorded yet.</p>
                            ) : (
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-slate-500">
                                    <th className="text-left pb-1 pr-4">Date</th>
                                    <th className="text-right pb-1 pr-4">Amount</th>
                                    <th className="text-left pb-1 pr-4">Method</th>
                                    <th className="text-left pb-1 pr-4">Reference</th>
                                    <th className="text-left pb-1 pr-4">Recorded by</th>
                                    <th className="text-left pb-1">Notes</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {history.map((p) => (
                                    <tr key={p.id}>
                                      <td className="py-1 pr-4 whitespace-nowrap">{formatDay(p.paid_date)}</td>
                                      <td className="py-1 pr-4 text-right">{b.currency} {Number(p.amount).toLocaleString()}</td>
                                      <td className="py-1 pr-4">{METHOD_LABEL[p.payment_method] ?? p.payment_method}</td>
                                      <td className="py-1 pr-4 text-slate-600 font-mono">{p.reference_no ?? '—'}</td>
                                      <td className="py-1 pr-4">{(p.recorded_by as any)?.full_name ?? '—'}</td>
                                      <td className="py-1 text-slate-600">{p.notes ?? '—'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </div>
  );
}
