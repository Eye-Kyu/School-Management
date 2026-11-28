import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { toLocalInput, fromLocalInput } from '../forms/localDateTime';

// Run as if in Nairobi (UTC+3, no DST), where the slice bug showed 3h early.
const originalTz = process.env.TZ;
beforeAll(() => { process.env.TZ = 'Africa/Nairobi'; });
afterAll(() => { process.env.TZ = originalTz; });

describe('toLocalInput', () => {
  it('shows a stored UTC time as local wall time', () => {
    expect(toLocalInput('2026-12-01T06:00:00+00:00', false)).toBe('2026-12-01T09:00');
  });
  it('gives a valid date-input value for all-day events', () => {
    expect(toLocalInput('2026-11-30T21:00:00.000Z', true)).toBe('2026-12-01');
  });
  it('is blank for blank or invalid input', () => {
    expect(toLocalInput('', false)).toBe('');
    expect(toLocalInput('nope', true)).toBe('');
  });
});

describe('fromLocalInput', () => {
  it('round-trips a datetime-local value', () => {
    const iso = fromLocalInput('2026-12-01T09:00')!;
    expect(iso).toBe('2026-12-01T06:00:00.000Z');
    expect(toLocalInput(iso, false)).toBe('2026-12-01T09:00');
  });
  it('spans the whole local day for date-only values', () => {
    expect(fromLocalInput('2026-12-01')).toBe('2026-11-30T21:00:00.000Z');
    expect(fromLocalInput('2026-12-01', { endOfDay: true })).toBe('2026-12-01T20:59:59.000Z');
  });
  it('returns null for blank or malformed values instead of throwing', () => {
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('01/12/2026')).toBeNull();
  });
});

describe('todayLocalIso', () => {
  it('uses the local date, not the UTC one, just after midnight', async () => {
    const { todayLocalIso } = await import('../forms/localDateTime');
    // 00:30 in Nairobi on 1 Dec is still 30 Nov in UTC.
    expect(todayLocalIso(new Date('2026-11-30T21:30:00Z'))).toBe('2026-12-01');
  });
});
