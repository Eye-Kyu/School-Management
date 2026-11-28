import { describe, it, expect } from 'vitest';
import { friendlyAuthError } from '../auth/authMessages';

describe('friendlyAuthError', () => {
  it.each([
    ['Invalid login credentials', /don’t match/],
    ['Auth session missing!', /expired or was already used/],
    ['Token has expired or is invalid', /code is wrong or has expired/],
    ['For security purposes, you can only request this after 47 seconds.', /Wait a minute/],
    ['New password should be different from the old password.', /haven’t used before/],
    ['Failed to fetch', /No connection/],
  ])('%s', (input, out) => {
    expect(friendlyAuthError(input)).toMatch(out);
  });

  it('passes unknown messages through and handles empty', () => {
    expect(friendlyAuthError('Something specific')).toBe('Something specific');
    expect(friendlyAuthError('')).toBe('Something went wrong. Please try again.');
  });
});
