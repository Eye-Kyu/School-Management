'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import UserAvatar from '@/components/UserAvatar';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';
import { useDashboardFeed } from '@/lib/hooks/useDashboardFeed';
import { timeAgo } from '@/lib/utils/timeAgo';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

type ConvUser = { id: string; full_name: string; avatar_url?: string | null };
type Conversation = {
  id: string;
  last_message_body: string | null;
  last_message_at: string | null;
  parent_unread_count: number;
  teacher_unread_count: number;
  admin_unread_count: number;
  is_flagged: boolean;
  parent: ConvUser | null;
  teacher: ConvUser | null;
  admin: ConvUser | null;
  student: { id: string; user: { full_name: string } } | null;
};
type TeacherContact = { user_id: string; user: ConvUser; studentIds?: string[]; studentNames?: string[] };
type StudentRef = { id: string; user: { full_name: string } };

const MAX_MESSAGE = 2000;

/** A labelled modal with Escape, backdrop close and focus return. */
function Dialog({ title, onClose, busy, children }: { title: string; onClose: () => void; busy?: boolean; children: React.ReactNode }) {
  const titleId = useId();
  const returnTo = useRef<HTMLElement | null>(null);
  useEscapeKey(!busy, onClose);
  useEffect(() => {
    returnTo.current = document.activeElement as HTMLElement | null;
    return () => returnTo.current?.focus?.();
  }, []);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" disabled={busy}
            className="text-slate-600 hover:text-slate-900 w-10 h-10 -m-2 rounded-lg flex items-center justify-center">
            <Icon name="x" className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function MessagesClient({
  role,
  initialConversations,
  userId,
  classTeacherOf,
}: {
  role: string;
  initialConversations: Conversation[];
  userId: string;
  classTeacherOf?: { id: string; name: string } | null;
}) {
  const router = useRouter();
  const convs = initialConversations;

  const isParent = role === 'PARENT';
  const isTeacher = role === 'TEACHER';
  const isAdmin = role === 'ADMIN';
  const canCompose = isParent || isTeacher || isAdmin;

  // Live read state. This list is server-rendered, so after reading a thread
  // and coming back its badge could still say "unread". The shared feed (the
  // same cache as the bell) lists every conversation with unread messages
  // and updates the moment a thread is read, so it is the source of truth
  // once loaded; the server counts are only the first paint.
  const { data: feed } = useDashboardFeed();
  const feedUnread = feed ? new Map(feed.conversations.map((c) => [c.id, c.unreadCount || 1])) : null;
  const serverUnread = (c: Conversation) => (isParent ? c.parent_unread_count : isTeacher ? c.teacher_unread_count : c.admin_unread_count);
  const unreadOf = (c: Conversation) => (feedUnread ? feedUnread.get(c.id) ?? 0 : serverUnread(c));
  const unreadTotal = convs.filter((c) => unreadOf(c) > 0).length;

  // A conversation started by someone else since this page rendered: reload
  // the list once so it appears.
  const refreshedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!feed) return;
    const known = new Set(convs.map((c) => c.id));
    const missing = feed.conversations.map((c) => c.id).filter((id) => !known.has(id)).join(',');
    if (missing && refreshedFor.current !== missing) {
      refreshedFor.current = missing;
      router.refresh();
    }
  }, [feed, convs, router]);

  // Compose modal state
  const [showCompose, setShowCompose] = useState(false);
  const [teacherContacts, setTeacherContacts] = useState<TeacherContact[]>([]);
  const [adminTeachers, setAdminTeachers] = useState<ConvUser[]>([]);
  const [adminParents, setAdminParents] = useState<ConvUser[]>([]);
  const [students, setStudents] = useState<StudentRef[]>([]);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [adminTab, setAdminTab] = useState<'TEACHER' | 'PARENT'>('TEACHER');
  const [selRecipient, setSelRecipient] = useState('');
  const [selStudent, setSelStudent] = useState('');
  const [bypassQuietHours, setBypassQuietHours] = useState(false);
  const [firstMsg, setFirstMsg] = useState('');
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [composeErrors, setComposeErrors] = useState<FieldErrors>({});

  async function openCompose() {
    setShowCompose(true);
    setCreateErr(null);
    setComposeErrors({});
    setFirstMsg('');
    setSelRecipient('');
    setSelStudent('');
    setBypassQuietHours(false);
    if (contactsLoaded) return;
    setContactsLoading(true);
    try {
      const data = await apiFetch<{
        role: string;
        contacts?: TeacherContact[];
        students?: StudentRef[];
        teachers?: ConvUser[];
        parents?: ConvUser[];
      }>('/messaging/contacts');
      if (isAdmin) {
        setAdminTeachers(data.teachers ?? []);
        setAdminParents(data.parents ?? []);
      } else {
        setTeacherContacts(data.contacts ?? []);
        setStudents(data.students ?? []);
      }
      setContactsLoaded(true);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Could not load contacts. Please try again.');
    } finally {
      setContactsLoading(false);
    }
  }

  const recipientLabel = isAdmin ? (adminTab === 'TEACHER' ? 'Teacher' : 'Parent') : isTeacher ? 'Parent' : 'Teacher';
  const currentRecipientList: ConvUser[] = adminTab === 'TEACHER' ? adminTeachers : adminParents;
  const COMPOSE_LABELS = { recipient: recipientLabel, message: 'Message' };
  const COMPOSE_IDS = { recipient: 'compose-recipient', message: 'compose-message' };

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreateErr(null);
    const errs: FieldErrors = {};
    if (!selRecipient) errs.recipient = `Choose the ${recipientLabel.toLowerCase()} to write to`;
    if (!firstMsg.trim()) errs.message = 'Write your message';
    setComposeErrors(errs);
    if (Object.keys(errs).length) return;

    setCreating(true);
    try {
      const result = await apiFetch<{ id: string }>('/messaging/conversations', {
        method: 'POST',
        body: JSON.stringify({
          recipientUserId: selRecipient,
          ...(isAdmin ? { recipientRole: adminTab, bypassQuietHours } : {}),
          ...(!isAdmin ? { studentId: selStudent || undefined } : {}),
          firstMessage: firstMsg.trim(),
        }),
      });
      router.push(`/messages/${result.id}`);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Could not send the message. Please try again.');
      setCreating(false);
    }
  }

  // Broadcast to class parents (Class Teacher only)
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastErr, setBroadcastErr] = useState<string | null>(null);
  const [broadcastErrors, setBroadcastErrors] = useState<FieldErrors>({});
  const [broadcastDone, setBroadcastDone] = useState<number | null>(null);

  async function handleBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!classTeacherOf) return;
    setBroadcastErr(null);
    const errs: FieldErrors = broadcastBody.trim() ? {} : { body: 'Write the message to send' };
    setBroadcastErrors(errs);
    if (Object.keys(errs).length) return;
    setBroadcasting(true);
    try {
      const result = await apiFetch<{ sent: number }>('/messaging/broadcast', {
        method: 'POST',
        body: JSON.stringify({ classId: classTeacherOf.id, body: broadcastBody.trim() }),
      });
      setBroadcastDone(result.sent);
      setBroadcastBody('');
      router.refresh();
    } catch (err) {
      setBroadcastErr(err instanceof Error ? err.message : 'Could not send the broadcast. Please try again.');
    } finally {
      setBroadcasting(false);
    }
  }

  const noContacts = contactsLoaded && (isAdmin ? currentRecipientList.length === 0 : teacherContacts.length === 0);

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Messages</h1>
          <p className="text-sm text-slate-600 mt-0.5" role="status" aria-live="polite">
            {convs.length} conversation{convs.length !== 1 ? 's' : ''}
            {unreadTotal > 0 && <> · <strong className="font-semibold text-slate-900">{unreadTotal} unread</strong></>}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {classTeacherOf && (
            <Button variant="secondary" onClick={() => { setShowBroadcast(true); setBroadcastErr(null); setBroadcastErrors({}); setBroadcastDone(null); }}>
              Message all {classTeacherOf.name} parents
            </Button>
          )}
          {canCompose && <Button onClick={openCompose}>New message</Button>}
        </div>
      </div>

      {convs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          No conversations yet.
          {canCompose && (
            <p className="mt-2">
              <button onClick={openCompose} className="text-slate-800 underline">
                {isParent ? "Send a message to your child's teacher." : 'Start a new conversation.'}
              </button>
            </p>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {convs.map((c) => {
            const other = [c.parent, c.teacher, c.admin].find((u) => u && u.id !== userId) ?? null;
            const unread = unreadOf(c);
            return (
              <li key={c.id}>
                <Link
                  href={`/messages/${c.id}`}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 hover:shadow-sm transition-shadow ${
                    unread > 0 ? 'border-blue-300 bg-blue-50/40' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="relative shrink-0">
                    <UserAvatar name={other?.full_name ?? '?'} avatarUrl={other?.avatar_url} size={40} />
                    {unread > 0 && (
                      <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-0.5 rounded-full bg-rose-600 text-[9px] font-bold text-white flex items-center justify-center ring-2 ring-white">
                        {unread > 9 ? '9+' : unread}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className={`text-sm truncate ${unread > 0 ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'}`}>
                        {other?.full_name ?? 'Unknown'}
                        <span className="sr-only">{unread > 0 ? `, ${unread} unread message${unread === 1 ? '' : 's'}` : ', read'}</span>
                      </p>
                      {c.last_message_at && (
                        <span className="text-xs text-slate-500 shrink-0">{timeAgo(c.last_message_at)}</span>
                      )}
                    </div>
                    {c.student && (
                      <p className="text-xs text-slate-500">About {c.student.user?.full_name}</p>
                    )}
                    <p className={`text-sm mt-0.5 truncate ${unread > 0 ? 'text-slate-800 font-medium' : 'text-slate-600'}`}>
                      {c.last_message_body ?? 'No messages yet'}
                    </p>
                  </div>
                  {c.is_flagged && (
                    <span className="shrink-0 text-xs bg-rose-100 text-rose-700 font-medium px-2 py-0.5 rounded-full"><Icon name="flag" label="Flagged" className="w-3 h-3" /></span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {showCompose && (
        <Dialog title="New message" onClose={() => setShowCompose(false)} busy={creating}>
          {contactsLoading ? (
            <p className="text-sm text-slate-600 py-4 text-center">Loading contacts…</p>
          ) : (
            <form onSubmit={handleCreate} noValidate className="space-y-3">
              <ErrorSummary errors={composeErrors} labels={COMPOSE_LABELS} ids={COMPOSE_IDS} message={createErr} />

              {isAdmin && (
                <div role="group" aria-label="Write to" className="flex gap-2">
                  {(['TEACHER', 'PARENT'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      aria-pressed={adminTab === tab}
                      onClick={() => { setAdminTab(tab); setSelRecipient(''); }}
                      className={`min-h-10 px-3 rounded-lg text-sm font-medium transition-colors ${
                        adminTab === tab ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {tab === 'TEACHER' ? 'Teachers' : 'Parents'}
                    </button>
                  ))}
                </div>
              )}

              <Field
                id={COMPOSE_IDS.recipient}
                label={recipientLabel}
                hint={noContacts ? (isTeacher
                  ? 'No parents found. You need to be assigned to a class with enrolled students.'
                  : isAdmin ? `No ${adminTab === 'TEACHER' ? 'teachers' : 'parents'} found.`
                  : 'No teachers found. Make sure your child is enrolled in a class with assigned teachers.') : undefined}
                error={composeErrors.recipient}
                required
              >
                {(p) => (
                  <select {...p} value={selRecipient} onChange={(e) => setSelRecipient(e.target.value)} className={inputClass}>
                    <option value="">Choose…</option>
                    {isAdmin
                      ? currentRecipientList.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)
                      : teacherContacts.map((c) => (
                          <option key={c.user_id} value={c.user_id}>
                            {c.user.full_name}
                            {isTeacher && c.studentNames && c.studentNames.length > 0 ? ` (parent of ${c.studentNames.join(', ')})` : ''}
                          </option>
                        ))}
                  </select>
                )}
              </Field>

              {!isAdmin && students.length > 1 && (
                <Field id="compose-student" label="About (optional)">
                  {(p) => (
                    <select {...p} value={selStudent} onChange={(e) => setSelStudent(e.target.value)} className={inputClass}>
                      <option value="">Not about one child</option>
                      {students.map((s) => <option key={s.id} value={s.id}>{s.user?.full_name}</option>)}
                    </select>
                  )}
                </Field>
              )}

              {isAdmin && (
                <label className="flex items-center gap-2 min-h-10 text-sm text-slate-800">
                  <input type="checkbox" checked={bypassQuietHours} onChange={(e) => setBypassQuietHours(e.target.checked)} className="h-5 w-5 rounded border-slate-300" />
                  Send even during the teacher&apos;s quiet hours
                </label>
              )}

              <Field id={COMPOSE_IDS.message} label={COMPOSE_LABELS.message} hint={`${firstMsg.length} / ${MAX_MESSAGE}`} error={composeErrors.message} required>
                {(p) => <textarea {...p} rows={4} value={firstMsg} onChange={(e) => setFirstMsg(e.target.value)} maxLength={MAX_MESSAGE} className={`${inputClass} resize-y`} />}
              </Field>

              <div className="flex gap-2 justify-end pt-1">
                <Button variant="ghost" onClick={() => setShowCompose(false)} disabled={creating}>Cancel</Button>
                <Button type="submit" loading={creating} loadingText="Sending…">Send message</Button>
              </div>
            </form>
          )}
        </Dialog>
      )}

      {showBroadcast && classTeacherOf && (
        <Dialog title={`Message all ${classTeacherOf.name} parents`} onClose={() => setShowBroadcast(false)} busy={broadcasting}>
          {broadcastDone !== null ? (
            <div className="space-y-3">
              <p role="status" className="text-sm text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2">
                Sent to {broadcastDone} parent{broadcastDone !== 1 ? 's' : ''}, each as their own conversation.
              </p>
              <Button onClick={() => setShowBroadcast(false)}>Done</Button>
            </div>
          ) : (
            <form onSubmit={handleBroadcast} noValidate className="space-y-3">
              <ErrorSummary errors={broadcastErrors} labels={{ body: 'Message' }} ids={{ body: 'broadcast-body' }} message={broadcastErr} />
              <Field
                id="broadcast-body"
                label="Message"
                hint={`Every parent in ${classTeacherOf.name} gets this as their own conversation they can reply to, not a group thread. ${broadcastBody.length} / ${MAX_MESSAGE}`}
                error={broadcastErrors.body}
                required
              >
                {(p) => <textarea {...p} rows={5} value={broadcastBody} onChange={(e) => setBroadcastBody(e.target.value)} maxLength={MAX_MESSAGE} className={`${inputClass} resize-y`} />}
              </Field>
              <div className="flex gap-2 justify-end pt-1">
                <Button variant="ghost" onClick={() => setShowBroadcast(false)} disabled={broadcasting}>Cancel</Button>
                <Button type="submit" loading={broadcasting} loadingText="Sending…">Send to class</Button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </div>
  );
}
