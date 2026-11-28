'use client';

import { useEffect, useRef } from 'react';

// The "There is a problem" box at the top of a form after a failed submit.
// It complements, never replaces, the inline error under each field
// (<Field error>): focus moves here so keyboard and screen-reader users land
// on it, and each item links to its field.
//
//   <ErrorSummary
//     errors={errors}                          // { name: 'Enter a term name', … }
//     labels={{ name: 'Name', endDate: 'End date' }}  // field order = list order
//     ids={{ name: 'term-name' }}              // field name -> element id (default: same)
//     message={serverError}                    // a failure not tied to one field
//   />

export function ErrorSummary({
  errors,
  labels,
  ids = {},
  message,
}: {
  /** Per-field messages, keyed by form field name. */
  errors: Record<string, string>;
  /** Field name -> visible label, in the order the fields appear. */
  labels: Record<string, string>;
  /** Field name -> element id, when it differs from the name. */
  ids?: Record<string, string>;
  /** A form-level error (e.g. the server refused), shown first. */
  message?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const items = Object.keys(labels).filter((k) => errors[k]);
  const formLevel = message ?? errors._form ?? null;
  const has = items.length > 0 || Boolean(formLevel);

  // Move focus here each time a submit fails (the error set changes).
  const signature = has ? `${formLevel ?? ''}|${items.map((k) => `${k}:${errors[k]}`).join('|')}` : '';
  useEffect(() => {
    if (signature) ref.current?.focus();
  }, [signature]);

  if (!has) return null;

  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      aria-labelledby="error-summary-title"
      className="rounded-lg border-2 border-rose-600 bg-rose-50 px-4 py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2"
    >
      <h2 id="error-summary-title" className="text-base font-semibold text-rose-800">
        {items.length > 0 ? 'Please fix the following' : 'Something went wrong'}
      </h2>
      {formLevel && <p className="mt-1 text-sm text-rose-800">{formLevel}</p>}
      {items.length > 0 && (
        <ul className="mt-1 space-y-1 text-sm">
          {items.map((k) => {
            const id = ids[k] ?? k;
            return (
              <li key={k}>
                <a
                  href={`#${id}`}
                  onClick={(e) => {
                    const el = document.getElementById(id);
                    if (!el) return;
                    e.preventDefault();
                    el.focus();
                    el.scrollIntoView({ block: 'center' });
                  }}
                  className="text-rose-800 underline underline-offset-2 hover:text-rose-950"
                >
                  {labels[k]}: {errors[k]}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
