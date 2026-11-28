// Converting between stored timestamps (ISO, usually UTC: "2026-12-01T06:00:00+00:00")
// and the values <input type="date"> / <input type="datetime-local"> use, which
// are in the viewer's local time with no offset ("2026-12-01T09:00").
//
// Slicing the ISO string instead (`iso.slice(0, 16)`) shows the UTC wall time,
// 3 hours early in Nairobi, and an all-day event's "2026-12-01T00:00" is not a
// valid date-input value at all, so the field came up blank.

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO timestamp -> local value for a date or datetime-local input. */
export function toLocalInput(iso: string, dateOnly: boolean): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return dateOnly ? date : `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Local input value -> ISO timestamp, or null when blank/invalid.
 * A date-only value means the start of that local day, or with `endOfDay`
 * its last second, so an all-day event lasts the whole day it names.
 */
export function fromLocalInput(value: string, opts: { endOfDay?: boolean } = {}): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m;
  const dateOnly = h === undefined;
  const local = new Date(
    Number(y), Number(mo) - 1, Number(d),
    dateOnly ? (opts.endOfDay ? 23 : 0) : Number(h),
    dateOnly ? (opts.endOfDay ? 59 : 0) : Number(mi),
    dateOnly && opts.endOfDay ? 59 : 0,
  );
  return Number.isNaN(local.getTime()) ? null : local.toISOString();
}

/**
 * Today's date in the viewer's local time, as YYYY-MM-DD. Not
 * `new Date().toISOString().slice(0, 10)`, which is the UTC date: before
 * 03:00 in Nairobi that is still yesterday.
 */
export function todayLocalIso(now: Date = new Date()): string {
  return toLocalInput(now.toISOString(), true);
}

/**
 * Whole days from today (local) to a YYYY-MM-DD date: 0 on the day itself,
 * negative once it has passed. `new Date(due) - Date.now()` measures to
 * 03:00 on that day in Nairobi (UTC midnight), so it went negative early.
 */
export function daysUntil(dateIso: string, today: string = todayLocalIso()): number {
  const day = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((day(dateIso.slice(0, 10)) - day(today)) / 86_400_000);
}
