import type { ZodError, ZodIssue } from 'zod';

export type FieldErrors = Record<string, string>;

/**
 * Turns a failed `schema.safeParse()` into one message per field (the first
 * issue for each top-level key), for <Field error> and <ErrorSummary>.
 *
 * The shared schemas in @school-manager/types also validate API requests, so
 * their messages are written for developers ("startDate must be before
 * endDate", Zod's "String must contain at least 1 character(s)"). Pass
 * `messages` to say it in the user's words; a function receives the issue,
 * e.g. to word a cross-field `refine` differently from "missing".
 */
export function fieldErrors(
  error: ZodError,
  messages: Record<string, string | ((issue: ZodIssue) => string)> = {},
): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_form');
    if (out[key]) continue;
    const custom = messages[key];
    out[key] = typeof custom === 'function' ? custom(issue) : custom ?? issue.message;
  }
  return out;
}
