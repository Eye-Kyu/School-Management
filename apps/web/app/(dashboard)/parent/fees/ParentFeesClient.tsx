'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/ui/Feedback';
import { TableScroll } from '@/components/ui/TableScroll';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';

// Same short date style as the attendance pages (e.g. 3 Dec 2026).
function formatPaidDate(d: string) {
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

type Balance = {
  id: string;
  student_id: string;
  amount_due: number;
  amount_paid: number;
  currency: string;
  notes: string | null;
  as_of_date: string;
  term: { name: string } | null;
};

type StudentInfo = {
  id: string;
  admission_no: string;
  user: { full_name: string };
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

const METHOD_LABEL: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank Transfer',
  mpesa: 'M-Pesa',
  cheque: 'Cheque',
  other: 'Other',
};

export default function ParentFeesClient({
  balances,
  studentMap,
  totalDue,
  totalPaid,
  currency,
}: {
  balances: Balance[];
  studentMap: Record<string, StudentInfo>;
  totalDue: number;
  totalPaid: number;
  currency: string;
}) {
  const totalOutstanding = totalDue - totalPaid;

  const [history, setHistory] = useState<Record<string, PaymentRecord[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<Record<string, string>>({});
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  const searchParams = useSearchParams();
  useEffect(() => {
    if (searchParams.get('payment') === 'done') setPaymentSuccess(true);
  }, [searchParams]);

  const toast = useToast();

  async function handlePay(b: Balance) {
    const amount = parseFloat(payAmount[b.id] ?? '') || (Number(b.amount_due) - Number(b.amount_paid));
    if (!amount || amount <= 0) return;
    setPayingId(b.id);
    try {
      const { authorizationUrl } = await apiFetch<{ authorizationUrl: string; reference: string }>(
        '/payments/initialize',
        { method: 'POST', body: JSON.stringify({ feeBalanceId: b.id, amount, currency: b.currency }) },
      );
      window.location.href = authorizationUrl;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Payment initialization failed');
      setPayingId(null);
    }
  }

  async function toggleHistory(balanceId: string) {
    if (expanded[balanceId]) {
      setExpanded((prev) => ({ ...prev, [balanceId]: false }));
      return;
    }
    if (history[balanceId]) {
      setExpanded((prev) => ({ ...prev, [balanceId]: true }));
      return;
    }
    setLoadingId(balanceId);
    try {
      const records = await apiFetch<PaymentRecord[]>(`/fees/${balanceId}/payments`);
      setHistory((prev) => ({ ...prev, [balanceId]: records }));
      setExpanded((prev) => ({ ...prev, [balanceId]: true }));
    } catch {
      // silently fail — button will still toggle off
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className={`rounded-xl p-5 ${totalOutstanding > 0 ? 'bg-amber-50 border border-amber-200' : 'bg-emerald-50 border border-emerald-200'}`}>
          <p className={`text-3xl font-bold ${totalOutstanding > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {currency} {totalOutstanding.toLocaleString()}
          </p>
          <p className={`text-base sm:text-sm mt-1 ${totalOutstanding > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {totalOutstanding > 0 ? 'Outstanding' : 'All paid'}
          </p>
        </div>
      </div>

      {paymentSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-4 flex items-center gap-3">
          <Icon name="check" className="w-6 h-6 text-emerald-700" />
          <div>
            <p className="font-semibold text-emerald-800">Payment received!</p>
            <p className="text-base sm:text-sm text-emerald-600">Your payment has been confirmed. Your balance will update shortly.</p>
          </div>
          <button onClick={() => setPaymentSuccess(false)} aria-label="Dismiss" className="ml-auto text-emerald-400 hover:text-emerald-600 text-xl">×</button>
        </div>
      )}

      <div className="hidden">{/* spacer — stats grid ends above */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
          <p className="text-3xl font-bold text-slate-700">{currency} {totalDue.toLocaleString()}</p>
          <p className="text-sm text-slate-500 mt-1">Total billed</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5">
          <p className="text-3xl font-bold text-emerald-700">{currency} {totalPaid.toLocaleString()}</p>
          <p className="text-base sm:text-sm text-emerald-600 mt-1">Total paid</p>
        </div>
      </div>

      {/* Balance records */}
      {balances.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-10 text-center text-base sm:text-sm text-slate-500">
          No fee records on file.
        </div>
      ) : (
        <div className="space-y-3">
          {balances.map((b) => {
            const outstanding = Number(b.amount_due) - Number(b.amount_paid);
            const student = studentMap[b.student_id];
            const paidPct = Number(b.amount_due) > 0
              ? Math.min(100, (Number(b.amount_paid) / Number(b.amount_due)) * 100)
              : 0;
            const isExpanded = expanded[b.id];
            const payments = history[b.id] ?? [];

            return (
              <div
                key={b.id}
                className={`bg-white rounded-xl border shadow-sm overflow-hidden ${
                  outstanding > 0 ? 'border-amber-200' : 'border-emerald-200'
                }`}
              >
                {/* Card header */}
                <div className={`px-5 py-3 flex items-center justify-between ${
                  outstanding > 0 ? 'bg-amber-50' : 'bg-emerald-50'
                }`}>
                  <div>
                    <p className="font-semibold text-slate-800">{student?.user?.full_name}</p>
                    <p className="text-xs text-slate-500">{b.term?.name ?? 'General'}</p>
                  </div>
                  <p className={`text-lg font-bold ${outstanding > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {outstanding > 0 ? `${b.currency} ${outstanding.toLocaleString()} due` : 'Paid'}
                  </p>
                </div>

                {/* Amounts */}
                <div className="px-5 py-3 grid grid-cols-2 gap-4 text-base sm:text-sm">
                  <div>
                    <p className="text-xs text-slate-500">Amount billed</p>
                    <p className="font-medium">{b.currency} {Number(b.amount_due).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Amount paid</p>
                    <p className="font-medium text-emerald-600">{b.currency} {Number(b.amount_paid).toLocaleString()}</p>
                  </div>
                  {b.notes && (
                    <div className="col-span-2">
                      <p className="text-xs text-slate-500">Note</p>
                      <p className="text-slate-600">{b.notes}</p>
                    </div>
                  )}
                </div>

                {/* Progress bar */}
                <div className="px-5 pb-3">
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${paidPct}%` }} />
                  </div>
                </div>

                {/* Pay Now section */}
                {outstanding > 0 && (
                  <div className="px-5 pb-3 border-t border-slate-100 pt-3 space-y-2">
                    <p className="text-base sm:text-sm font-medium text-slate-700">Pay online via M-Pesa or card</p>
                    <div className="flex gap-2 items-center flex-wrap">
                      <input
                        type="number"
                        min="1"
                        max={outstanding}
                        value={payAmount[b.id] ?? ''}
                        onChange={(e) => setPayAmount((p) => ({ ...p, [b.id]: e.target.value }))}
                        placeholder={`${outstanding.toLocaleString()} (full amount)`}
                        aria-label={`Payment amount for ${student?.user?.full_name ?? 'this balance'}`}
                        inputMode="decimal"
                        className="flex-1 min-w-0 min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                      />
                      <Button
                        onClick={() => handlePay(b)}
                        loading={payingId === b.id}
                        loadingText="Redirecting…"
                        variant="success"
                        className="shrink-0"
                      >
                        Pay {b.currency}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Payment history toggle */}
                <div className="px-5 pb-3 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => toggleHistory(b.id)}
                    disabled={loadingId === b.id}
                    aria-expanded={isExpanded}
                    className="-mx-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors disabled:opacity-50"
                  >
                    <Icon name="chevron" className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    {loadingId === b.id ? 'Loading…' : isExpanded ? 'Hide payments' : 'View payment history'}
                  </button>

                  {isExpanded && (
                    <div className="mt-3">
                      {payments.length === 0 ? (
                        <p className="text-base sm:text-sm text-slate-600">No payments recorded yet.</p>
                      ) : (
                        <>
                        {/* Phones: one row per payment, reference included (parents quote it as proof of payment). */}
                        <ul className="sm:hidden divide-y divide-slate-100">
                          {payments.map((p) => (
                            <li key={p.id} className="py-2.5 flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm text-slate-800">{formatPaidDate(p.paid_date)} · {METHOD_LABEL[p.payment_method] ?? p.payment_method}</p>
                                <p className="text-sm text-slate-600 break-all">Ref: {p.reference_no ?? '—'}</p>
                              </div>
                              <p className="text-base font-semibold text-emerald-700 tabular shrink-0">{b.currency} {Number(p.amount).toLocaleString()}</p>
                            </li>
                          ))}
                        </ul>
                        <div className="hidden sm:block">
                          <TableScroll label="Payment history">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-slate-600 text-xs border-b border-slate-100">
                                  <th className="text-left pb-1 font-medium">Date</th>
                                  <th className="text-left pb-1 font-medium">Method</th>
                                  <th className="text-right pb-1 font-medium">Amount</th>
                                  <th className="text-left pb-1 pl-4 font-medium">Reference</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-50">
                                {payments.map((p) => (
                                  <tr key={p.id}>
                                    <td className="py-1.5 text-slate-700">{formatPaidDate(p.paid_date)}</td>
                                    <td className="py-1.5 text-slate-700">{METHOD_LABEL[p.payment_method] ?? p.payment_method}</td>
                                    <td className="py-1.5 text-right font-medium text-emerald-700 tabular">{b.currency} {Number(p.amount).toLocaleString()}</td>
                                    <td className="py-1.5 pl-4 text-slate-600">{p.reference_no ?? '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </TableScroll>
                        </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
