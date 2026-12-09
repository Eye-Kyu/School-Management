// Named per-route limits, applied with @Throttle(LIMITS.x). The global
// default (see app.module.ts) is 120 requests/minute per session or IP.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const LIMITS = {
  /** Paid Anthropic calls. Per session; the monthly per-school token cap is the real budget guard. */
  ai: { default: { limit: 20, ttl: HOUR } },
  /** CSV imports: heavy, per-row DB work. */
  import: { default: { limit: 5, ttl: MINUTE } },
  /** PDF rendering. */
  receipt: { default: { limit: 30, ttl: MINUTE } },
  /** Public, unauthenticated endpoints keyed by IP. */
  publicLow: { default: { limit: 10, ttl: MINUTE } },
  health: { default: { limit: 60, ttl: MINUTE } },
} as const;
