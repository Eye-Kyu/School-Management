/**
 * Accepts an amount the way a bursar types it ("5,000", "KES 5 000.50") and
 * returns the plain digits the shared MoneyAmount schema requires ("5000",
 * "5000.50"). Anything else is returned stripped of separators, for the
 * schema to reject with a field error.
 */
export function normalizeAmount(v: string): string {
  return v.trim().replace(/^(KES|KSH|KSHS|SH)\.?\s*/i, '').replace(/[,\s]/g, '');
}
