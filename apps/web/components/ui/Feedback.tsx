'use client';

// App-wide feedback: toasts (useToast) and a promise-based confirmation
// dialog (useConfirm), replacing window.alert / window.confirm.
//
//   const toast = useToast();
//   const confirm = useConfirm();
//   if (!(await confirm({ title: 'Delete this event?', confirmLabel: 'Delete', tone: 'danger' }))) return;
//   toast.success('Event deleted');
//   toast.error(err instanceof Error ? err.message : 'Delete failed');
//
//   const prompt = usePrompt();   // replaces window.prompt
//   const reason = await prompt({ title: 'Revoke this prefect?', label: 'Reason (optional)' });
//   if (reason === null) return;  // cancelled; '' means confirmed with nothing typed
//
// The dialog follows RetagModal.tsx's overlay shape (CLAUDE.md §9), plus what
// the hand-rolled modals lack: labelled role="dialog", Escape to cancel, Tab
// kept inside the dialog, and focus returned to the triggering control.
//
// Outside <FeedbackProvider> (e.g. a component test rendering one component),
// the hooks fall back to window.confirm and console, so nothing throws.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon } from './Icon';

type ToastTone = 'success' | 'error' | 'info';
type ToastItem = { id: number; tone: ToastTone; message: string };

export type ConfirmOptions = {
  title: string;
  /** Optional longer explanation under the title. */
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 'danger' styles the confirm button red, for deletes and other losses. */
  tone?: 'default' | 'danger';
};

export type PromptOptions = ConfirmOptions & {
  /** Visible label for the text box. */
  label: string;
  placeholder?: string;
  /** Confirm stays clickable; an empty value shows an error instead. */
  required?: boolean;
  defaultValue?: string;
  maxLength?: number;
};

type DialogResult = { ok: boolean; value: string };
type Pending = ConfirmOptions & { input?: Omit<PromptOptions, keyof ConfirmOptions>; resolve: (r: DialogResult) => void };

type ToastApi = {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
};

type FeedbackContextValue = {
  toast: ToastApi;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  prompt: (opts: PromptOptions) => Promise<string | null>;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

const fallback: FeedbackContextValue = {
  toast: {
    success: (m) => console.info(m),
    error: (m) => console.error(m),
    info: (m) => console.info(m),
  },
  confirm: async (o) =>
    typeof window !== 'undefined' && window.confirm(o.body ? `${o.title}\n\n${o.body}` : o.title),
  prompt: async (o) => (typeof window !== 'undefined' ? window.prompt(o.label, o.defaultValue) : null),
};

export function useToast(): ToastApi {
  return (useContext(FeedbackContext) ?? fallback).toast;
}

export function useConfirm(): (opts: ConfirmOptions) => Promise<boolean> {
  return (useContext(FeedbackContext) ?? fallback).confirm;
}

/** Resolves to the typed text, '' if left blank, or null when cancelled. */
export function usePrompt(): (opts: PromptOptions) => Promise<string | null> {
  return (useContext(FeedbackContext) ?? fallback).prompt;
}

const TOAST_MS: Record<ToastTone, number> = { success: 4000, info: 5000, error: 7000 };

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((ts) => ts.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((tone: ToastTone, message: string) => {
    const id = nextId.current++;
    // Keep at most 3 on screen; the oldest goes first.
    setToasts((ts) => [...ts.slice(-2), { id, tone, message }]);
    window.setTimeout(() => dismiss(id), TOAST_MS[tone]);
  }, [dismiss]);

  const open = useCallback((next: Pending) => {
    setPending((prev) => {
      prev?.resolve({ ok: false, value: '' }); // a second dialog supersedes an open one
      return next;
    });
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => {
    open({ ...opts, resolve: (r) => resolve(r.ok) });
  }), [open]);

  const prompt = useCallback(({ label, placeholder, required, defaultValue, maxLength, ...opts }: PromptOptions) =>
    new Promise<string | null>((resolve) => {
      open({ ...opts, input: { label, placeholder, required, defaultValue, maxLength }, resolve: (r) => resolve(r.ok ? r.value.trim() : null) });
    }), [open]);

  const value = useMemo<FeedbackContextValue>(() => ({
    toast: {
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      info: (m) => push('info', m),
    },
    confirm,
    prompt,
  }), [push, confirm, prompt]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {pending && (
        <ConfirmDialog
          {...pending}
          onDone={(ok, value = '') => {
            pending.resolve({ ok, value });
            setPending(null);
          }}
        />
      )}

      {/* Persistent live region so screen readers announce new toasts. */}
      <div
        aria-live="polite"
        className="fixed z-[60] bottom-4 inset-x-4 sm:inset-x-auto sm:right-6 sm:bottom-6 flex flex-col items-stretch sm:items-end gap-2 pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg text-sm sm:max-w-sm bg-white ${
              t.tone === 'error'
                ? 'border-rose-200 text-rose-800'
                : t.tone === 'success'
                  ? 'border-emerald-200 text-emerald-800'
                  : 'border-slate-200 text-slate-800'
            }`}
          >
            <span className="flex-1 min-w-0 break-words">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="-mr-2 -my-1.5 shrink-0 rounded p-1.5 text-slate-500 hover:text-slate-800"
              aria-label="Dismiss"
            >
              <Icon name="x" className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
}

function ConfirmDialog({
  title,
  body,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  input,
  onDone,
}: ConfirmOptions & { input?: Pending['input']; onDone: (ok: boolean, value?: string) => void }) {
  const titleId = useId();
  const bodyId = useId();
  const inputId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(input?.defaultValue ?? '');
  const [inputError, setInputError] = useState('');

  function submit() {
    if (input?.required && !value.trim()) {
      setInputError(`Enter ${input.label.toLowerCase()}`);
      inputRef.current?.focus();
      return;
    }
    onDone(true, value);
  }

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    // A prompt starts in its text box; destructive confirms start on Cancel,
    // so a stray Enter doesn't delete.
    (input ? inputRef : tone === 'danger' ? cancelRef : confirmRef).current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDone(false);
      } else if (e.key === 'Tab') {
        const items = [inputRef.current, cancelRef.current, confirmRef.current].filter(Boolean) as HTMLElement[];
        const i = items.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        items[(i + (e.shiftKey ? items.length - 1 : 1)) % items.length]?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      returnTo?.focus?.();
    };
    // onDone changes identity each render of the provider; the dialog only
    // needs the handler that was current when it opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onDone(false); }}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={body ? bodyId : undefined}
        className="bg-white rounded-xl shadow-xl max-w-md w-full p-5 space-y-4"
      >
        <div>
          <h2 id={titleId} className="text-lg font-semibold text-slate-800">{title}</h2>
          {body && <p id={bodyId} className="text-sm text-slate-600 mt-1 whitespace-pre-line">{body}</p>}
        </div>
        {input && (
          <div className="space-y-1">
            <label htmlFor={inputId} className="block text-sm font-medium text-slate-800">
              {input.label}
              {input.required && <span className="text-rose-600" aria-hidden="true"> *</span>}
            </label>
            <textarea
              ref={inputRef}
              aria-label={input.label}
              id={inputId}
              rows={3}
              value={value}
              maxLength={input.maxLength}
              placeholder={input.placeholder}
              required={input.required}
              aria-invalid={inputError ? true : undefined}
              aria-describedby={inputError ? `${inputId}-error` : undefined}
              onChange={(e) => { setValue(e.target.value); setInputError(''); }}
              // Ctrl/Cmd+Enter confirms; plain Enter is a new line.
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300 aria-[invalid=true]:border-rose-500"
            />
            {inputError && <p id={`${inputId}-error`} className="text-sm text-rose-700">{inputError}</p>}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onDone(false)}
            className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={submit}
            className={`px-4 py-2 rounded-lg text-white text-sm font-medium ${
              tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-slate-900 hover:bg-slate-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
