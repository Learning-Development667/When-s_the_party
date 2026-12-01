import { describe, it, expect } from 'vitest';
import { dayMarkLine } from '../../src/lib/dayMark.js';
import { markSource, statusOn } from '../../src/lib/scoring.js';

const line = (parts) => parts.join('');

describe('dayMarkLine (the day panel in My dates)', () => {
  it('never says "Marked as Free" for a day nobody marked', () => {
    // Answered up to March (beta round 5: past that it is 'unset', not filled in).
    const av = { days: {}, thru: '2027-03' };
    const ymd = '2027-03-10';
    expect(markSource(av, ymd)).toBe('blank');
    expect(line(dayMarkLine(statusOn(av, ymd, { own: true }), markSource(av, ymd)))).toBe('Not marked (counts as free)');
    expect(line(dayMarkLine('f', 'blank'))).not.toMatch(/Marked as/);
  });
  it('beta round 5: a day past how far ahead I have answered is never "Marked as Free"', () => {
    const me = { days: { '2026-12-12': 'b' }, repeat: {} };
    expect(markSource(me, '2027-01-15')).toBe('unset');
    expect(line(dayMarkLine(statusOn(me, '2027-01-15', { own: true }), markSource(me, '2027-01-15')))).toBe('Not filled in yet (your groups see that you haven\'t added dates for this month)');
  });
  it('says a blank day counts as busy when marking free days', () => {
    expect(line(dayMarkLine('b', 'blank'))).toBe('Not marked (counts as busy, as you mark the days you\'re free)');
  });
  it('names a hand mark plainly', () => {
    expect(dayMarkLine('b', 'hand')).toEqual(['Marked as ', 'Busy', '']);
    expect(line(dayMarkLine('e', 'hand'))).toBe('Marked as PM free');
    expect(line(dayMarkLine('f', 'hand'))).toBe('Marked as Free');
  });
  it('says where a pattern or party mark comes from', () => {
    expect(line(dayMarkLine('b', 'pattern'))).toBe('Marked as Busy by your weekly pattern');
    expect(line(dayMarkLine('m', 'party'))).toBe('Marked as Maybe because you\'re going to a party');
  });
  it('has no em dashes', () => {
    for (const s of ['blank', 'hand', 'pattern', 'party']) for (const c of ['b', 'm', 'e', 'a', 'f']) expect(line(dayMarkLine(c, s))).not.toMatch(/—/);
  });
});
