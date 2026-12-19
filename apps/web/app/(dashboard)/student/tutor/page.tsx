'use client';

import { useState, useRef, useEffect } from 'react';
import BackButton from '@/components/BackButton';
import { API_BASE } from '@/lib/api';
import { useModuleAccess } from '@/lib/hooks/useModuleAccess';

type Message = { role: 'user' | 'assistant'; content: string; loading?: boolean };

export default function AiTutorPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: "Hi! I'm your school's AI tutor. I can help you understand topics from your curriculum. What would you like to learn about today?",
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  // One id per page load, groups every turn in this chat into one
  // conversation for the teacher-review log.
  const [conversationId] = useState(() => crypto.randomUUID());
  const { isModuleEnabled, loading: modulesLoading } = useModuleAccess();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || sending) return;

    const userMsg = input.trim();
    setInput('');
    setSending(true);

    // Add user message + loading assistant placeholder
    const history = messages
      .filter((m) => !m.loading)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

    setMessages((p) => [
      ...p,
      { role: 'user', content: userMsg },
      { role: 'assistant', content: '', loading: true },
    ]);

    try {
      const res = await fetch(
        `${API_BASE}/ai/tutor`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${await getToken()}`,
          },
          body: JSON.stringify({ question: userMsg, history, conversationId }),
        },
      );

      if (!res.ok || !res.body) {
        // 429 carries a readable reason (rate limit or the school's monthly
        // AI allowance); anything else stays generic.
        const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
        throw new Error(res.status === 429 && typeof body?.message === 'string' ? body.message : 'Request failed');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') break;
          try {
            const { text, error } = JSON.parse(data) as { text?: string; error?: string };
            if (error) throw new Error(error);
            if (text) {
              full += text;
              setMessages((p) => p.map((m, i) => i === p.length - 1 ? { ...m, content: full } : m));
            }
          } catch { /* ignore parse errors */ }
        }
      }

      setMessages((p) => p.map((m, i) => i === p.length - 1 ? { ...m, loading: false } : m));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'An error occurred';
      setMessages((p) => p.map((m, i) => i === p.length - 1 ? { role: 'assistant', content: `Sorry, I couldn't get a response: ${msg}` } : m));
    } finally {
      setSending(false);
    }
  }

  // Closes the direct-navigation bypass the audit flagged — the sidebar
  // link is already filtered by moduleKey, but that alone never stopped
  // someone from just typing /student/tutor into the address bar.
  if (!modulesLoading && !isModuleEnabled('ai_tutor')) {
    return (
      <div className="flex flex-col items-center justify-center h-shell-fill max-w-2xl text-center px-4">
        <BackButton href="/student" />
        <p className="mt-6 text-slate-500">AI Tutor isn&apos;t enabled for your school.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-shell-fill max-w-2xl">
      {/* Header */}
      <div className="flex items-center gap-3 pb-4 border-b border-slate-200 shrink-0">
        <BackButton href="/student" />
        <div aria-hidden="true" className="w-9 h-9 rounded-full bg-pear flex items-center justify-center text-ink text-sm font-semibold shrink-0">AI</div>
        <div>
          <p className="font-semibold text-slate-800">AI Tutor</p>
          <p className="text-xs text-slate-500">Answers from your school curriculum only</p>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-4 space-y-4 px-1">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} gap-2`}>
            {m.role === 'assistant' && (
              <div aria-hidden="true" className="w-7 h-7 rounded-full bg-pear flex items-center justify-center text-ink text-[11px] font-semibold shrink-0 mt-0.5">AI</div>
            )}
            <div
              className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-base sm:text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-slate-900 text-white rounded-br-sm'
                  : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-sm'
              }`}
            >
              {m.loading && !m.content ? (
                <div className="flex gap-1 items-center h-4">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              ) : (
                <p className="whitespace-pre-wrap">{m.content}</p>
              )}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={send} className="border-t border-slate-200 pt-3 pb-2 flex gap-2 shrink-0">
        <label htmlFor="tutor-question" className="sr-only">Your question</label>
        {/* Stays enabled while the tutor answers, so focus isn't lost and the
            next question can be typed; send() ignores submits mid-answer. */}
        <input
          id="tutor-question"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about any topic from your curriculum…"
          enterKeyHint="send"
          autoComplete="off"
          className="flex-1 min-h-11 rounded-xl border border-slate-300 px-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
        />
        <button
          type="submit"
          disabled={sending}
          aria-busy={sending || undefined}
          className="min-h-11 px-4 rounded-xl bg-violet-700 text-white text-sm font-medium hover:bg-violet-800 disabled:opacity-50 transition-colors"
        >
          {sending ? 'Answering…' : 'Ask'}
        </button>
      </form>

      <p className="text-center text-xs text-slate-500 pb-1">
        Powered by Claude · Answers limited to school curriculum
      </p>
    </div>
  );
}

async function getToken(): Promise<string> {
  const { createClient } = await import('@/lib/supabase/client');
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? '';
}
