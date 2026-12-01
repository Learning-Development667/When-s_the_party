import { describe, it, expect, vi } from 'vitest';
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

describe('a part of the app that failed to load (an update arrived mid-use)', () => {
  it('is recognised in Chrome, Safari and Firefox wording', async () => {
    const { isChunkError } = await import('../../src/lib/util.js');
    expect(isChunkError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/index.esm-abc.js'))).toBe(true);
    expect(isChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkError(new TypeError('error loading dynamically imported module: https://x/a.js'))).toBe(true);
    expect(isChunkError(new Error('Unable to preload CSS for /assets/a.css'))).toBe(true);
    expect(isChunkError(new Error('permission-denied'))).toBe(false);
    expect(isChunkError(null)).toBe(false);
  });
  it('tells the person to tap Update now, or to check their connection when offline', async () => {
    const { friendlyError } = await import('../../src/lib/util.js');
    const err = new TypeError('Importing a module script failed.');
    vi.stubGlobal('navigator', { onLine: true });
    expect(friendlyError(err)).toMatch(/Update now/);
    vi.stubGlobal('navigator', { onLine: false });
    expect(friendlyError(err)).toMatch(/check your connection/i);
    vi.unstubAllGlobals();
    expect(friendlyError({ code: 'unavailable' })).toMatch(/offline/);
  });
});
