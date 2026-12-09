'use client';

// What happened to a new account's invite, shown to the admin right after
// creating it (or after "Resend invite"). The copy-link button is the
// fallback when email/SMS isn't configured or didn't go through: the admin
// can forward the link on WhatsApp or read it out.

import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';

export type InviteResult = {
  kind: 'SET_PASSWORD' | 'PHONE_SIGN_IN';
  link: string;
  deliveredTo: string[];
  delivered: boolean;
  waitingForGuardian?: boolean;
};

export function InviteNotice({ name, invite, onDismiss }: {
  name: string;
  invite: InviteResult | null;
  onDismiss: () => void;
}) {
  const toast = useToast();

  async function copy() {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite.link);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy. Select the link and copy it instead.');
    }
  }

  let message: string;
  if (!invite) {
    message = `${name}'s account was created, but the invite could not be prepared. Use "Resend invite" on their row.`;
  } else if (invite.waitingForGuardian) {
    message = `${name}'s account was created. Their set-up link goes to their parent or guardian automatically once one is added. You can also share this link with the guardian yourself:`;
  } else if (invite.delivered) {
    message = invite.kind === 'PHONE_SIGN_IN'
      ? `${name} was sent an SMS (${invite.deliveredTo.join(', ')}) explaining how to sign in with their phone number.`
      : `A set-up link was sent to ${invite.deliveredTo.join(', ')}. It works for 7 days.`;
  } else {
    message = invite.kind === 'PHONE_SIGN_IN'
      ? `${name}'s account was created, but the SMS didn't go out. Tell them to sign in at this address with their phone number:`
      : `${name}'s account was created, but the invite couldn't be sent. Share this set-up link with them (it works for 7 days):`;
  }

  return (
    <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 space-y-2">
      <p>{message}</p>
      {invite && (
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-1 text-xs text-slate-800 border border-emerald-200">
            {invite.link}
          </code>
          <Button size="sm" variant="secondary" onClick={copy}>Copy link</Button>
        </div>
      )}
      <Button size="sm" variant="ghost" onClick={onDismiss}>Dismiss</Button>
    </div>
  );
}

/** Row action: issue a fresh invite (revokes the old link) and show the result. */
export function ResendInviteButton({ userId, onResult }: {
  userId: string;
  onResult: (invite: InviteResult) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function resend() {
    setBusy(true);
    try {
      onResult(await apiFetch<InviteResult>(`/invites/users/${userId}`, { method: 'POST' }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not resend the invite');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button size="sm" variant="ghost" loading={busy} loadingText="Sending…" onClick={resend}>
      Resend invite
    </Button>
  );
}
