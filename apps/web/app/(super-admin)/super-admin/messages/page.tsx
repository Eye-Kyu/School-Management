'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useConfirm, useToast } from '@/components/ui/Feedback';

type School = { id: string; name: string };
type Package = { id: string; name: string };
type SentMessage = {
  id: string; subject: string; body: string; sent_at: string;
  recipientCount: number; readCount: number;
};

type Audience =
  | { type: 'ALL' }
  | { type: 'PACKAGE'; packageId: string }
  | { type: 'MANUAL'; schoolIds: string[] };

export default function SuperAdminMessagesPage() {
  const [schools, setSchools] = useState<School[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  const [sent, setSent] = useState<SentMessage[]>([]);
  const [loadingSent, setLoadingSent] = useState(true);

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [audienceType, setAudienceType] = useState<'ALL' | 'PACKAGE' | 'MANUAL'>('ALL');
  const [packageId, setPackageId] = useState('');
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const confirm = useConfirm();
  const toast = useToast();

  function loadSent() {
    setLoadingSent(true);
    apiFetch<SentMessage[]>('/super-admin/platform-messages')
      .then(setSent)
      .catch((e) => setLoadErr(`Could not load sent messages: ${e instanceof Error ? e.message : 'unknown error'}`))
      .finally(() => setLoadingSent(false));
  }

  useEffect(() => {
    // Were .catch(() => {}): an empty school or package list looked like there were none.
    apiFetch<School[]>('/super-admin/schools').then(setSchools).catch((e) => setLoadErr(`Could not load schools: ${e instanceof Error ? e.message : 'unknown error'}`));
    apiFetch<Package[]>('/super-admin/packages').then(setPackages).catch((e) => setLoadErr(`Could not load packages: ${e instanceof Error ? e.message : 'unknown error'}`));
    loadSent();
  }, []);

  function toggleSchool(id: string) {
    setSelectedSchoolIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setSuccess('');
    if (!subject.trim()) { setError('Enter a subject.'); return; }
    if (!body.trim()) { setError('Write the message.'); return; }

    let audience: Audience;
    if (audienceType === 'ALL') {
      audience = { type: 'ALL' };
    } else if (audienceType === 'PACKAGE') {
      if (!packageId) { setError('Select a package.'); return; }
      audience = { type: 'PACKAGE', packageId };
    } else {
      if (selectedSchoolIds.size === 0) { setError('Select at least one school.'); return; }
      audience = { type: 'MANUAL', schoolIds: Array.from(selectedSchoolIds) };
    }

    // One click used to reach every school's admins; say who first.
    const who = audienceType === 'ALL' ? 'the admins of every school'
      : audienceType === 'PACKAGE' ? `admins of every school on ${packages.find((p) => p.id === packageId)?.name ?? 'that package'}`
      : `admins of ${selectedSchoolIds.size} school${selectedSchoolIds.size === 1 ? '' : 's'}`;
    if (!(await confirm({ title: `Send “${subject.trim()}”?`, body: `It goes to ${who} and can't be recalled.`, confirmLabel: 'Send' }))) return;

    setSending(true);
    try {
      const result = await apiFetch<{ recipientCount: number }>('/super-admin/platform-messages', {
        method: 'POST',
        body: JSON.stringify({ subject: subject.trim(), body: body.trim(), audience }),
      });
      setSuccess(`Sent to ${result.recipientCount} school admin${result.recipientCount !== 1 ? 's' : ''}.`);
      toast.success('Message sent');
      setSubject(''); setBody(''); setAudienceType('ALL'); setPackageId(''); setSelectedSchoolIds(new Set());
      loadSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold">Platform Messages</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Broadcast in-app announcements to School Admins. One-way — there is no reply thread; direct them to the support channel for responses.
        </p>
      </div>

      {loadErr && <p role="alert" className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{loadErr}</p>}

      <form onSubmit={handleSend} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        {success && <p role="status" className="text-sm text-emerald-700">{success}</p>}

        <div>
          <label htmlFor="messages-f1" className="block text-sm font-medium text-slate-700">Subject</label>
          <input id="messages-f1" value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={200}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>

        <div>
          <label htmlFor="messages-f2" className="block text-sm font-medium text-slate-700">Message</label>
          <textarea id="messages-f2" value={body} onChange={(e) => setBody(e.target.value)} required rows={5} maxLength={5000}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm resize-none" />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">Audience</label>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" checked={audienceType === 'ALL'} onChange={() => setAudienceType('ALL')} />
              All schools ({schools.length})
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" checked={audienceType === 'PACKAGE'} onChange={() => setAudienceType('PACKAGE')} />
              Schools on a specific package
            </label>
            {audienceType === 'PACKAGE' && (
              <select value={packageId} onChange={(e) => setPackageId(e.target.value)}
                className="ml-6 rounded-md border border-slate-300 px-2 py-1.5 text-sm">
                <option value="">Select package…</option>
                {packages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" checked={audienceType === 'MANUAL'} onChange={() => setAudienceType('MANUAL')} />
              Manually select schools
            </label>
            {audienceType === 'MANUAL' && (
              <div className="ml-6 max-h-48 overflow-y-auto border border-slate-200 rounded-md p-2 space-y-1">
                {schools.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={selectedSchoolIds.has(s.id)} onChange={() => toggleSchool(s.id)} />
                    {s.name}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        <button type="submit" disabled={sending}
          className="bg-slate-900 text-white px-4 py-2 rounded-md text-sm font-medium disabled:opacity-50">
          {sending ? 'Sending…' : 'Send broadcast'}
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Sent messages</h2>
        {loadingSent ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : sent.length === 0 ? (
          <p className="text-sm text-slate-500">No messages sent yet.</p>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            {sent.map((m) => (
              <div key={m.id} className="px-5 py-3">
                <div className="flex items-center justify-between">
                  <p className="font-medium text-sm">{m.subject}</p>
                  <span className="text-xs text-slate-500">
                    {m.readCount} of {m.recipientCount} read
                  </span>
                </div>
                <p className="text-sm text-slate-600 mt-1 line-clamp-2">{m.body}</p>
                <p className="text-xs text-slate-500 mt-1">{new Date(m.sent_at).toLocaleString()}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
