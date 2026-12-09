import { randomBytes } from 'crypto';

/**
 * A password nobody is ever shown. Admin-created accounts get one so the
 * auth user exists, then the person sets their own through an invite link
 * (invites/invites.service.ts). Replaces the old Math.random() temp
 * passwords, which were neither secret nor random enough.
 */
export function strongRandomPassword(): string {
  // 24 bytes -> 32 base64url chars; suffix guarantees any complexity rule.
  return `${randomBytes(24).toString('base64url')}Aa1!`;
}
