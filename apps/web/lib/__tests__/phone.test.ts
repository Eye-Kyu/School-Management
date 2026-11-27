import { describe, it, expect } from 'vitest';
import { PhoneNumber } from '@school-manager/types';
import { normalizePhone } from '../forms/phone';

describe('normalizePhone', () => {
  it.each([
    ['0712 345 678', '+254712345678'],
    ['0712-345-678', '+254712345678'],
    ['0110 123 456', '+254110123456'],
    ['254712345678', '+254712345678'],
    ['712345678', '+254712345678'],
    ['+254 712 345 678', '+254712345678'],
    ['+44 20 7946 0958', '+442079460958'],
  ])('%s -> %s', (input, out) => {
    expect(normalizePhone(input)).toBe(out);
    expect(PhoneNumber.safeParse(out).success).toBe(true);
  });

  it('leaves unrecognised input for the schema to reject', () => {
    expect(normalizePhone('12345')).toBe('12345');
    expect(PhoneNumber.safeParse(normalizePhone('12345')).success).toBe(false);
  });

  it('keeps empty as empty (optional fields)', () => {
    expect(normalizePhone('   ')).toBe('');
  });
});
