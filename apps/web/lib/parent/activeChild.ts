// Which of a parent's children the per-child pages (grades, attendance,
// homework, timetable) show. The choice persists across pages in a cookie,
// set by the top-bar ChildSwitcher. A ?studentId= query param still wins,
// for deep links.
//
// The cookie is only a preference: every candidate is checked against the
// caller's own guardian-linked children, and RLS is the real boundary anyway.

export const ACTIVE_CHILD_COOKIE = 'parent_active_child';

/** Routes whose content is about one child at a time. */
export const PER_CHILD_PATHS = [
  '/parent/grades',
  '/parent/attendance',
  '/parent/homework',
  '/parent/timetable',
];

/**
 * First candidate id that is one of `students`. With none, falls back to the
 * student with the lowest id: guardian rows come back in no fixed order, and
 * the layout's switcher and each page resolve independently, so the fallback
 * must not depend on row order or they could disagree.
 * Pass candidates in priority order, e.g. [searchParams.studentId, cookie].
 */
export function pickActiveChild<T extends { id: string }>(
  students: T[],
  candidates: (string | null | undefined)[],
): T | undefined {
  for (const id of candidates) {
    if (!id) continue;
    const match = students.find((s) => s.id === id);
    if (match) return match;
  }
  return students.reduce<T | undefined>((min, s) => (!min || s.id < min.id ? s : min), undefined);
}
