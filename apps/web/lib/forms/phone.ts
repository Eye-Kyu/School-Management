/**
 * Accepts a phone number the way people in Kenya usually type it and returns
 * the E.164 form the shared PhoneNumber schema (and Supabase SMS sign-in)
 * require. Anything that isn't recognisably a Kenyan mobile/landline is
 * returned with separators stripped, so the schema can still reject it with
 * a field error rather than this guessing.
 *
 *   "0712 345 678" -> "+254712345678"
 *   "254712345678" -> "+254712345678"
 *   "712345678"    -> "+254712345678"
 *   "+44 20 7946 0958" -> "+442079460958"
 */
export function normalizePhone(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const plus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (plus) return `+${digits}`;
  if (/^0[17]\d{8}$/.test(digits)) return `+254${digits.slice(1)}`; // 07xx / 01xx local
  if (/^254[17]\d{8}$/.test(digits)) return `+${digits}`; // 2547xx without +
  if (/^[17]\d{8}$/.test(digits)) return `+254${digits}`; // 7xx without leading 0
  return digits;
}

export const PHONE_HINT = 'e.g. 0712 345 678 or +254712345678';
