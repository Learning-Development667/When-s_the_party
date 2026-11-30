import { describe, it, expect } from 'vitest';
import { initials } from '../../src/lib/util.js';

describe('initials', () => {
  it('takes the first letters of the first and last names', () => {
    expect(initials('Mark Brown')).toBe('MB');
    expect(initials('jo')).toBe('J');
  });
  it('skips emoji and symbols instead of showing half of one', () => {
    expect(initials('🎉 Sam Taylor')).toBe('ST');
    expect(initials('Priya 🌸')).toBe('P');
    expect(initials('🎉')).toBe('?');
  });
  it('handles accented and non-Latin letters', () => {
    expect(initials('Élodie Ørsted')).toBe('ÉØ');
  });
});
