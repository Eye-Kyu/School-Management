import { describe, it, expect } from 'vitest';
import { pickActiveChild } from '../parent/activeChild';

const kids = [{ id: 'c' }, { id: 'a' }, { id: 'b' }];

describe('pickActiveChild', () => {
  it('uses the first candidate that is one of the children', () => {
    expect(pickActiveChild(kids, ['b', 'c'])?.id).toBe('b');
  });

  it('skips candidates that are not the parent’s children', () => {
    expect(pickActiveChild(kids, ['someone-else', 'c'])?.id).toBe('c');
  });

  it('falls back to the lowest id regardless of row order', () => {
    expect(pickActiveChild(kids, [undefined, null])?.id).toBe('a');
    expect(pickActiveChild([...kids].reverse(), [])?.id).toBe('a');
  });

  it('returns undefined with no children', () => {
    expect(pickActiveChild([], ['a'])).toBeUndefined();
  });
});
