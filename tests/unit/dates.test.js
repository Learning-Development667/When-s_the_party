import { describe, it, expect } from 'vitest';
import { addDays, dowOf, daysBetween, rollingMonths, rangeOf, fmtDay, fmtTime, isValidYmd, isWeekend, relativeDay } from '../../src/lib/dates.js';

describe('dates', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
  it('knows the day of the week', () => {
    expect(dowOf('2026-11-28')).toBe(6); // Saturday
    expect(isWeekend('2026-11-29')).toBe(true);
    expect(isWeekend('2026-11-30')).toBe(false);
  });
  it('counts days between dates', () => {
    expect(daysBetween('2026-11-28', '2026-12-25')).toBe(27);
  });
  it('builds a rolling 12 months starting this month, Monday first', () => {
    const months = rollingMonths('2026-11-28', 12);
    expect(months).toHaveLength(12);
    expect(months[0].key).toBe('2026-11');
    expect(months[11].key).toBe('2027-10');
    // 1 November 2026 is a Sunday: six blanks before it.
    expect(months[0].cells.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(months[3].days).toHaveLength(28);
  });
  it('lists a range in either direction', () => {
    expect(rangeOf('2026-12-03', '2026-12-01')).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });
  it('formats in UK style', () => {
    expect(fmtDay('2026-12-05')).toBe('Sat 5 Dec');
    expect(fmtTime('19:30')).toBe('7.30pm');
    expect(fmtTime('09:00')).toBe('9am');
  });
  it('validates dates', () => {
    expect(isValidYmd('2026-02-30')).toBe(false);
    expect(isValidYmd('2026-02-28')).toBe(true);
  });
});

describe('relativeDay', () => {
  it('says today, tomorrow and yesterday', () => {
    expect(relativeDay('2026-12-01', '2026-12-01')).toBe('today');
    expect(relativeDay('2026-12-02', '2026-12-01')).toBe('tomorrow');
    expect(relativeDay('2026-11-30', '2026-12-01')).toBe('yesterday');
  });
  it('keeps "in 3 days" and "3 days ago" on one line (non-breaking spaces)', () => {
    expect(relativeDay('2026-12-04', '2026-12-01')).toBe('in\u00a03\u00a0days');
    expect(relativeDay('2026-11-28', '2026-12-01')).toBe('3\u00a0days\u00a0ago');
    expect(relativeDay('2027-01-01', '2026-12-01')).not.toMatch(/ /);
  });
});
