'use client';

import { useId } from 'react';

// Label + control + hint + error, wired together: the label is tied to the
// control by id (only 47 of the app's 264 <label>s use htmlFor today), and
// hint/error are announced through aria-describedby. The error string is the
// same local `error` state every hand-rolled form here already keeps.
//
//   <Field label="Term name" error={error}>
//     {(p) => <input {...p} className={inputClass} value={name} onChange={...} />}
//   </Field>

export const inputClass =
  // text-base on phones: iOS Safari zooms the page when an input under 16px is focused.
  'w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 ' +
  'placeholder:text-slate-500 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300 ' +
  'aria-[invalid=true]:border-rose-500 disabled:opacity-50';

type ControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  required?: boolean;
};

export function Field({
  id: idProp,
  label,
  hint,
  error,
  required,
  children,
}: {
  /** Set when an <ErrorSummary> links here; otherwise an id is generated. */
  id?: string;
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: (control: ControlProps) => React.ReactNode;
}) {
  const generated = useId();
  const id = idProp ?? generated;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
        {required && <span className="text-rose-600" aria-hidden="true"> *</span>}
      </label>
      {children({
        id,
        'aria-describedby': describedBy,
        ...(error ? { 'aria-invalid': true as const } : {}),
        ...(required ? { required: true } : {}),
      })}
      {hint && <p id={hintId} className="text-sm text-slate-600">{hint}</p>}
      {error && <p id={errorId} className="text-sm text-rose-700">{error}</p>}
    </div>
  );
}
