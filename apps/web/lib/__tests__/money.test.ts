import { describe, it, expect } from 'vitest';
import { MoneyAmount } from '@school-manager/types';
import { normalizeAmount } from '../forms/money';

describe('normalizeAmount', () => {
  it.each([
    ['5000', '5000'],
    ['5,000', '5000'],
    [' 12 500.50 ', '12500.50'],
    ['KES 5,000', '5000'],
    ['Ksh.1,200', '1200'],
  ])('%s -> %s', (input, out) => {
    expect(normalizeAmount(input)).toBe(out);
    expect(MoneyAmount.safeParse(out).success).toBe(true);
  });

  it('leaves nonsense for the schema to reject', () => {
    expect(MoneyAmount.safeParse(normalizeAmount('five thousand')).success).toBe(false);
    expect(MoneyAmount.safeParse(normalizeAmount('5.000,50')).success).toBe(false);
  });
});
