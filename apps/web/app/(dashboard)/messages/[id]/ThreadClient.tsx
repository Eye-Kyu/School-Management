'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/api';
import { useMarkConversationRead } from '@/lib/hooks/useDashboardFeed';
import UserAvatar from '@/components/UserAvatar';
import { Icon } from '@/components/ui/Icon';
import { todayLocalIso, toLocalInput } from '@/lib/forms/localDateTime';

type Message = {
  id: string;
  sender_id: string;
  body: string;
  is_flagged: boolean;
  read_at: string | null;
  created_at: string;
};

type ConvUser = { id: string; full_name: string; avatar_url?: string | null };

const MAX_MESSAGE = 2000;

/** "10:42 am" today, "Tue 26 Nov, 10:42 am" otherwise (time alone was ambiguous for older messages). */
function stamp(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: true });
  if (toLocalInput(iso, true) === todayLocalIso()) return time;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

/** Touch keyboards have no Shift+Enter, so Enter there must make a new line. */
function enterSends() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: fine)').matches;
}

export default function ThreadClient({
  conversationId,
  initialMessages,
  currentUserId,
  otherParty,
}: {
  conversationId: string;
  initialMessages: Message[];
  currentUserId: string;
  otherParty: ConvUser;
}) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const supabase = createClient();
  // Bug 2 fix (exploration-bugs Phase 1 audit): raw apiFetch here never
  // invalidated the shared TanStack Query cache the unread badge reads
  // from. Destructuring `mutate` (stable across renders, per TanStack
  // Query) rather than holding the whole hook result keeps both effects'
  // dependency arrays accurate without causing extra re-fires.
  const { mutate: markConversationRead } = useMarkConversationRead();

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Opening the thread reads it: the bell, the sidebar badge and the
  // Messages list all drop together (they share the feed cache).
  useEffect(() => {
    markConversationRead(conversationId);
  }, [conversationId, markConversationRead]);

  // Real-time: new messages, and read receipts on the ones I sent (UPDATE
  // sets read_at). Without the UPDATE listener "Read" only showed after a reload.
  useEffect(() => {
    const channel = supabase
      .channel(`conv-${conversationId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (msg.sender_id !== currentUserId) markConversationRead(conversationId);
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, ...msg } : m)));
        },
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [conversationId, currentUserId, supabase, markConversationRead]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!body.trim()) {
      setError('Type a message first.');
      inputRef.current?.focus();
      return;
    }
    setSending(true); setError('');
    try {
      await apiFetch(`/messaging/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: body.trim() }),
      });
      setBody('');
      // The API returns no message row; reload the thread so the message
      // shows even when the realtime connection is down (it used to vanish).
      const fresh = await apiFetch<Message[]>(`/messaging/conversations/${conversationId}/messages`).catch(() => null);
      if (fresh) setMessages((prev) => {
        const ids = new Set(fresh.map((m) => m.id));
        return [...fresh, ...prev.filter((m) => !ids.has(m.id))].sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
    } catch (err) {
      // Keep what they typed.
      setError(err instanceof Error ? err.message : 'Could not send. Please try again.');
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && enterSends()) {
      e.preventDefault();
      send();
    }
  }

  // The last message of mine the other person has read.
  const lastReadMineId = [...messages].reverse().find((m) => m.sender_id === currentUserId && m.read_at)?.id;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div role="log" aria-label={`Conversation with ${otherParty.full_name}`} aria-live="polite" className="flex-1 overflow-y-auto py-4 space-y-3 px-1">
        {messages.length === 0 && (
          <p className="text-center text-sm text-slate-600 py-10">No messages yet. Start the conversation.</p>
        )}
        {messages.map((msg) => {
          const isMine = msg.sender_id === currentUserId;
          return (
            <div key={msg.id} className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}>
              {!isMine && <UserAvatar name={otherParty.full_name} avatarUrl={otherParty.avatar_url} size={28} />}
              <div className="max-w-[80%] sm:max-w-[75%]">
                <div
                  className={`rounded-2xl px-4 py-2.5 text-base sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                    isMine ? 'bg-slate-900 text-white rounded-br-sm' : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-sm'
                  } ${msg.is_flagged ? 'ring-2 ring-rose-400' : ''}`}
                >
                  <span className="sr-only">{isMine ? 'You' : otherParty.full_name}: </span>
                  {msg.body}
                  {msg.is_flagged && <span className="ml-2"><Icon name="flag" label="Flagged for review" className="w-3 h-3" /></span>}
                </div>
                <p className={`text-xs mt-0.5 text-slate-500 ${isMine ? 'text-right' : 'text-left'}`}>
                  {stamp(msg.created_at)}
                  {isMine && (msg.read_at
                    ? msg.id === lastReadMineId && <span className="text-slate-700"> · Read</span>
                    : ' · Sent')}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-slate-200 bg-white pt-3 pb-2">
        {error && <p id="reply-error" role="alert" className="text-sm text-rose-700 mb-1 px-1">{error}</p>}
        <form onSubmit={send} noValidate className="flex items-end gap-2">
          <label htmlFor="reply-body" className="sr-only">Reply to {otherParty.full_name}</label>
          <textarea
            id="reply-body"
            ref={inputRef}
            value={body}
            onChange={(e) => { setBody(e.target.value); if (error) setError(''); }}
            onKeyDown={handleKeyDown}
            rows={1}
            maxLength={MAX_MESSAGE}
            enterKeyHint="send"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'reply-error' : undefined}
            placeholder="Type a message…"
            className="flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 max-h-32 overflow-y-auto"
            style={{ minHeight: '2.75rem' }}
          />
          <button
            type="submit"
            disabled={sending}
            aria-busy={sending || undefined}
            className="shrink-0 min-h-11 rounded-xl bg-slate-900 text-white px-4 text-sm font-medium hover:bg-slate-700 disabled:opacity-50 transition-colors"
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </form>
        <p className="hidden [@media(pointer:fine)]:block text-xs text-slate-500 mt-1 px-1">Enter to send, Shift+Enter for a new line.</p>
      </div>
    </div>
  );
}
