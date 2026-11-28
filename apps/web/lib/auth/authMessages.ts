/**
 * Supabase Auth error text ("Invalid login credentials", "Auth session
 * missing!", "Token has expired or is invalid", rate-limit notices) shown to
 * parents and teachers in plain words. Unknown messages pass through.
 */
export function friendlyAuthError(message: string | undefined | null): string {
  const m = (message ?? '').toLowerCase();
  if (!m) return 'Something went wrong. Please try again.';
  if (m.includes('invalid login credentials')) return 'That email and password don’t match. Check them and try again, or reset your password.';
  if (m.includes('email not confirmed')) return 'This email address hasn’t been confirmed yet. Ask your school admin to resend the invitation.';
  if (m.includes('auth session missing') || m.includes('session_not_found') || m.includes('jwt expired')) {
    return 'This password-reset link has expired or was already used. Request a new one.';
  }
  if (m.includes('token has expired') || (m.includes('otp') && m.includes('invalid'))) return 'That code is wrong or has expired. Check it, or ask for a new code.';
  if (m.includes('should be different from the old password')) return 'Choose a password you haven’t used before.';
  if (m.includes('password should be at least')) return 'Use a longer password: at least 8 characters.';
  if (m.includes('weak') && m.includes('password')) return 'That password is too easy to guess. Use a longer one, mixing words and numbers.';
  if (m.includes('for security purposes') || m.includes('rate limit') || m.includes('too many')) {
    return 'Too many attempts. Wait a minute, then try again.';
  }
  if (m.includes('failed to fetch') || m.includes('network')) return 'No connection. Check your internet and try again.';
  if (m.includes('signups not allowed') || m.includes('user not found')) return 'There’s no account for that. Ask your school admin to add you.';
  return message!;
}
