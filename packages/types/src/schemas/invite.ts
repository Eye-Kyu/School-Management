import { z } from 'zod';

// =============================================================================
// Invite links (/welcome?token=…) for admin-created accounts.
// =============================================================================

// 32 random bytes, base64url: 43 chars. Bounded so junk can't be hashed at length.
const InviteToken = z.string().min(20).max(100);

export const InvitePreviewInput = z.object({ token: InviteToken });
export type InvitePreviewInput = z.infer<typeof InvitePreviewInput>;

// Same rule as /update-password: at least 8 characters.
export const InviteAcceptInput = z.object({
  token: InviteToken,
  password: z.string().min(8).max(72),
});
export type InviteAcceptInput = z.infer<typeof InviteAcceptInput>;
