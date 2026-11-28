'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getCurrentUserRow } from '@/lib/supabase/currentUser';
import { apiFetch } from '@/lib/api';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

type DeletionReq = { id: string; status: string; reason: string | null; created_at: string; requester: { full_name: string } | null; target: { full_name: string; email: string } | null };
type ApiToken = { id: string; name: string; scopes: string[]; last_used_at: string | null; expires_at: string | null; created_at: string };
type WebhookEp = { id: string; url: string; events: string[]; is_active: boolean; created_at: string };

const AVAILABLE_EVENTS = ['grade.posted', 'attendance.marked', 'fee.paid'];
const TOKEN_SCOPES = ['grades:read', 'attendance:read', 'students:read', 'fees:read'];
const STATUS_LABEL: Record<string, string> = { PENDING: 'Waiting for review', APPROVED: 'Approved', REJECTED: 'Rejected' };
const RETENTION_DAYS = 30;

function uid() { return crypto.randomUUID().replace(/-/g, '').slice(0, 32); }
const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function isHttpsUrl(v: string) {
  try { return new URL(v).protocol === 'https:'; } catch { return false; }
}

function Checks({ legend, id, options, value, onChange, error }: {
  legend: string; id: string; options: string[]; value: string[]; onChange: (v: string[]) => void; error?: string;
}) {
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="block text-sm font-medium text-slate-800 mb-1">{legend}</legend>
      <div className="flex gap-x-4 gap-y-1 flex-wrap">
        {options.map((o, i) => (
          <label key={o} className="flex items-center gap-2 min-h-9 text-sm text-slate-800 cursor-pointer">
            <input
              id={i === 0 ? id : undefined}
              type="checkbox"
              className="h-5 w-5 rounded border-slate-300"
              checked={value.includes(o)}
              onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))}
            />
            <span className="font-mono text-xs">{o}</span>
          </label>
        ))}
      </div>
      {error && <p id={`${id}-error`} className="text-sm text-rose-700 mt-1">{error}</p>}
    </fieldset>
  );
}

export default function ComplianceClient({
  deletionRequests: initialDR,
  apiTokens: initialTokens,
}: {
  deletionRequests: DeletionReq[];
  apiTokens: ApiToken[];
}) {
  const supabase = createClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [requests, setRequests] = useState(initialDR);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [tokens, setTokens] = useState(initialTokens);
  const [webhooks, setWebhooks] = useState<WebhookEp[]>([]);
  const [webhooksLoaded, setWebhooksLoaded] = useState(false);
  const [webhooksLoading, setWebhooksLoading] = useState(false);
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>(AVAILABLE_EVENTS);
  const [creatingWh, setCreatingWh] = useState(false);
  const [whErrors, setWhErrors] = useState<FieldErrors>({});
  const [whServerError, setWhServerError] = useState<string | null>(null);
  const [newWhSecret, setNewWhSecret] = useState<string | null>(null);

  const [tokenName, setTokenName] = useState('');
  const [scopes, setScopes] = useState(['grades:read', 'attendance:read']);
  const [creating, setCreating] = useState(false);
  const [tokenErrors, setTokenErrors] = useState<FieldErrors>({});
  const [tokenServerError, setTokenServerError] = useState<string | null>(null);
  const [newToken, setNewToken] = useState<string | null>(null);

  async function loadWebhooks() {
    setWebhooksLoading(true);
    try {
      setWebhooks(await apiFetch<WebhookEp[]>('/payments/webhooks'));
      setWebhooksLoaded(true);
    } catch (err) {
      // Was .catch(() => []): a failure looked like "no endpoints configured".
      toast.error(`Could not load webhook endpoints: ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setWebhooksLoading(false);
    }
  }

  async function createWebhook(e: React.FormEvent) {
    e.preventDefault();
    setWhServerError(null);
    const errs: FieldErrors = {};
    if (!whUrl.trim()) errs.url = 'Enter the endpoint URL';
    else if (!isHttpsUrl(whUrl.trim())) errs.url = 'Use a full https:// address, e.g. https://example.com/webhook';
    if (whEvents.length === 0) errs.events = 'Choose at least one event';
    setWhErrors(errs);
    if (Object.keys(errs).length) return;

    setCreatingWh(true);
    try {
      const result = await apiFetch<WebhookEp & { secret: string }>('/payments/webhooks', {
        method: 'POST',
        body: JSON.stringify({ url: whUrl.trim(), events: whEvents }),
      });
      setWebhooks((p) => [...p, result]);
      setNewWhSecret(result.secret);
      setWhUrl('');
    } catch (err) {
      setWhServerError(err instanceof Error ? err.message : 'Could not add the endpoint. Please try again.');
    } finally {
      setCreatingWh(false);
    }
  }

  async function deleteWebhook(w: WebhookEp) {
    if (!(await confirm({ title: 'Delete this webhook endpoint?', body: w.url, confirmLabel: 'Delete', tone: 'danger' }))) return;
    try {
      await apiFetch(`/payments/webhooks/${w.id}`, { method: 'DELETE' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the endpoint');
      return;
    }
    setWebhooks((p) => p.filter((x) => x.id !== w.id));
    toast.success('Endpoint deleted');
  }

  async function handleReview(r: DeletionReq, approve: boolean) {
    const who = r.target?.full_name ?? 'this person';
    // Approving schedules a permanent delete; it used to happen on one click.
    const ok = await confirm(approve
      ? {
          title: `Approve deleting ${who}’s data?`,
          body: `Their account and personal data will be permanently deleted after ${RETENTION_DAYS} days. This cannot be undone once it runs.`,
          confirmLabel: 'Approve deletion',
          tone: 'danger',
        }
      : { title: `Reject the request to delete ${who}’s data?`, body: 'Their data stays as it is.', confirmLabel: 'Reject request' });
    if (!ok) return;

    setReviewingId(r.id);
    const hardDeleteAfter = approve ? new Date(Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString() : null;
    const me = await getCurrentUserRow('id');
    const { error } = await supabase.from('deletion_requests').update({
      status: approve ? 'APPROVED' : 'REJECTED',
      reviewed_by_id: me?.id,
      reviewed_at: new Date().toISOString(),
      hard_delete_after: hardDeleteAfter,
    }).eq('id', r.id);
    setReviewingId(null);
    // Was unchecked: the badge changed even when the update was refused.
    if (error) { toast.error(`Could not save the decision: ${error.message}`); return; }
    setRequests((p) => p.map((x) => x.id === r.id ? { ...x, status: approve ? 'APPROVED' : 'REJECTED' } : x));
    toast.success(approve ? `Deletion approved; it runs in ${RETENTION_DAYS} days` : 'Request rejected');
  }

  async function createToken(e: React.FormEvent) {
    e.preventDefault();
    setTokenServerError(null);
    const errs: FieldErrors = {};
    if (!tokenName.trim()) errs.name = 'Name the token after what will use it, e.g. BI Dashboard';
    if (scopes.length === 0) errs.scopes = 'Choose at least one scope';
    setTokenErrors(errs);
    if (Object.keys(errs).length) return;

    setCreating(true); setNewToken(null);
    const raw = uid();
    const me = await getCurrentUserRow('id, school_id');

    // Hash the token (SHA-256) — server-side only in a real system; we store hash here for display
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
      .then((buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join(''));

    const { data, error } = await supabase.from('api_tokens').insert({
      school_id: me?.school_id,
      created_by_id: me?.id,
      name: tokenName.trim(),
      token_hash: hash,
      scopes,
    }).select('id, name, scopes, last_used_at, expires_at, created_at').single();
    setCreating(false);

    if (error || !data) {
      setTokenServerError(`Could not create the token${error?.message ? `: ${error.message}` : '. Please try again.'}`);
      return;
    }
    setTokens((p) => [data as ApiToken, ...p]);
    setNewToken(`sm_${raw}`); // display once
    setTokenName('');
  }

  async function revokeToken(t: ApiToken) {
    if (!(await confirm({ title: `Revoke “${t.name}”?`, body: 'Any integrations using it will stop working.', confirmLabel: 'Revoke', tone: 'danger' }))) return;
    const { error: revokeError } = await supabase.from('api_tokens').delete().eq('id', t.id);
    if (revokeError) {
      toast.error(revokeError.message);
      return;
    }
    setTokens((p) => p.filter((x) => x.id !== t.id));
    toast.success('Token revoked');
  }

  const smallBtn = 'min-h-9 px-3 rounded-lg text-sm font-medium transition-colors disabled:opacity-50';

  return (
    <div className="space-y-8">
      {/* Deletion requests */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-800">Data deletion requests</h2>
        {requests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No deletion requests.</div>
        ) : (
          <ul className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
            {requests.map((r) => (
              <li key={r.id} className="px-5 py-4 flex flex-wrap items-start gap-x-4 gap-y-2">
                <div className="flex-1 min-w-[14rem]">
                  <p className="font-medium text-slate-800">
                    {r.target?.full_name ?? 'Unknown user'}{' '}
                    {r.target?.email && <span className="text-slate-500 font-normal text-sm">({r.target.email})</span>}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">Requested by {r.requester?.full_name ?? 'unknown'} · {formatDate(r.created_at)}</p>
                  {r.reason && <p className="text-sm text-slate-600 mt-1">{r.reason}</p>}
                </div>
                <div className="shrink-0 flex flex-wrap items-center gap-2">
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${r.status === 'PENDING' ? 'bg-amber-100 text-amber-800' : r.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                    {STATUS_LABEL[r.status] ?? r.status}
                  </span>
                  {r.status === 'PENDING' && (
                    <>
                      <button onClick={() => handleReview(r, true)} disabled={reviewingId === r.id}
                        className={`${smallBtn} bg-rose-600 text-white hover:bg-rose-700`}>
                        Approve deletion
                      </button>
                      <button onClick={() => handleReview(r, false)} disabled={reviewingId === r.id}
                        className={`${smallBtn} border border-slate-300 text-slate-700 hover:bg-slate-50`}>
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* API tokens */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-800">API tokens</h2>
        <p className="text-sm text-slate-600">Read-only tokens for third-party integrations (e.g. a BI tool or parent app).</p>

        <form onSubmit={createToken} noValidate className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <ErrorSummary errors={tokenErrors} labels={{ name: 'Token name', scopes: 'Scopes' }} ids={{ name: 'token-name', scopes: 'token-scopes' }} message={tokenServerError} />
          <div className="flex flex-wrap gap-4 items-end">
            <div className="w-full sm:w-56">
              <Field id="token-name" label="Token name" error={tokenErrors.name} required>
                {(p) => <input {...p} value={tokenName} onChange={(e) => setTokenName(e.target.value)} placeholder="e.g. BI Dashboard" maxLength={100} className={inputClass} />}
              </Field>
            </div>
            <Checks legend="Scopes" id="token-scopes" options={TOKEN_SCOPES} value={scopes} onChange={setScopes} error={tokenErrors.scopes} />
            <Button type="submit" loading={creating} loadingText="Creating…">Create token</Button>
          </div>
        </form>

        {newToken && (
          <div role="status" className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <p className="text-sm font-semibold text-amber-900 mb-1">Copy this token now. It won&apos;t be shown again:</p>
            <code className="block text-xs font-mono bg-white border border-amber-200 rounded px-3 py-2 break-all">{newToken}</code>
            <button onClick={() => setNewToken(null)} className="text-sm text-amber-900 mt-2 underline">Dismiss</button>
          </div>
        )}

        {tokens.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No tokens yet.</div>
        ) : (
          <ul className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
            {tokens.map((t) => (
              <li key={t.id} className="px-5 py-3 flex items-center gap-4">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-800">{t.name}</p>
                  <p className="text-xs text-slate-500">{t.scopes.join(', ')} · Created {formatDate(t.created_at)}{t.last_used_at ? ` · Last used ${formatDate(t.last_used_at)}` : ' · Never used'}</p>
                </div>
                <button onClick={() => revokeToken(t)} aria-label={`Revoke ${t.name}`}
                  className={`${smallBtn} text-rose-700 hover:text-rose-900 hover:bg-rose-50 shrink-0`}>Revoke</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Webhooks */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-800">Webhooks</h2>
          {!webhooksLoaded && (
            <Button variant="secondary" size="sm" onClick={loadWebhooks} loading={webhooksLoading} loadingText="Loading…">Show endpoints</Button>
          )}
        </div>
        <p className="text-sm text-slate-600">Receive real-time events when grades are posted, attendance is marked, or fees are paid.</p>

        <form onSubmit={createWebhook} noValidate className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <ErrorSummary errors={whErrors} labels={{ url: 'Endpoint URL', events: 'Events' }} ids={{ url: 'webhook-url', events: 'webhook-events' }} message={whServerError} />
          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[14rem]">
              <Field id="webhook-url" label="Endpoint URL" error={whErrors.url} required>
                {(p) => <input {...p} type="url" inputMode="url" autoCapitalize="none" spellCheck={false} value={whUrl} onChange={(e) => setWhUrl(e.target.value)} placeholder="https://your-server.com/webhook" className={inputClass} />}
              </Field>
            </div>
            <Checks legend="Events" id="webhook-events" options={AVAILABLE_EVENTS} value={whEvents} onChange={setWhEvents} error={whErrors.events} />
            <Button type="submit" loading={creatingWh} loadingText="Adding…">Add endpoint</Button>
          </div>
        </form>

        {newWhSecret && (
          <div role="status" className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <p className="text-sm font-semibold text-amber-900 mb-1">Copy your signing secret. It is shown once only:</p>
            <code className="block text-xs font-mono bg-white border border-amber-200 rounded px-3 py-2 break-all">{newWhSecret}</code>
            <p className="text-sm text-amber-900 mt-1">Verify webhooks by checking the <code>X-Webhook-Signature</code> header (HMAC-SHA256 of the body).</p>
            <button onClick={() => setNewWhSecret(null)} className="text-sm text-amber-900 mt-2 underline">Dismiss</button>
          </div>
        )}

        {webhooksLoaded && webhooks.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No webhook endpoints configured.</div>
        )}

        {webhooks.length > 0 && (
          <ul className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
            {webhooks.map((w) => (
              <li key={w.id} className="px-5 py-3 flex items-center gap-4">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-800 truncate">{w.url}</p>
                  <p className="text-xs text-slate-500">{w.events.join(', ')}</p>
                </div>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${w.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                  {w.is_active ? 'Active' : 'Inactive'}
                </span>
                <button onClick={() => deleteWebhook(w)} aria-label={`Delete ${w.url}`}
                  className={`${smallBtn} text-rose-700 hover:text-rose-900 hover:bg-rose-50 shrink-0`}>Delete</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
