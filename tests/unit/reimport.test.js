// Beta round 2 (item 14): importing the phone calendar again keeps days in step.
import { describe, it, expect } from 'vitest';
import { applyBrush, setMarkingMode, statusOn } from '../../src/lib/scoring.js';
import { clearDays, nextRecord, reimportPlan, stillImported } from '../../src/lib/reimport.js';

const TODAY = '2026-12-01';
const LAST = '2027-11-30';
const window = { from: TODAY, to: LAST };
const importAll = (av, statuses) => Object.entries(statuses).reduce((a, [d, s]) => applyBrush(a, d, s), av);

describe('importing again', () => {
  // First import: the Edinburgh trip (17 to 19 December) and a night out on the 11th.
  const first = { '2026-12-11': 'b', '2026-12-17': 'b', '2026-12-18': 'b', '2026-12-19': 'b' };
  const base = { days: { '2026-12-24': 'b', '2026-12-31': 'm' }, repeat: {}, auto: {} };
  const plan1 = reimportPlan(base, { days: {} }, first, window);
  const after1 = importAll(base, plan1.add);
  const record1 = { days: nextRecord(base, { days: {} }, after1, { added: plan1.add, today: TODAY }) };

  it('remembers exactly the days the import marked', () => {
    expect(plan1.add).toEqual(first);
    expect(record1.days).toEqual(first);
  });
  it('the trip moves to January and the night out is cancelled: old days are offered for clearing, hand marks never', () => {
    const now = { '2027-01-08': 'b', '2027-01-09': 'b', '2027-01-10': 'b', '2026-12-24': 'b' };
    const plan = reimportPlan(after1, record1, now, window);
    expect(plan.add).toEqual({ '2027-01-08': 'b', '2027-01-09': 'b', '2027-01-10': 'b' }); // 24 Dec was marked by hand
    expect(plan.clear).toEqual(['2026-12-11', '2026-12-17', '2026-12-18', '2026-12-19']);
    let after = clearDays(after1, plan.clear);
    after = importAll(after, plan.add);
    expect(statusOn(after, '2026-12-18')).toBe('f');
    expect(statusOn(after, '2026-12-24')).toBe('b');
    expect(statusOn(after, '2026-12-31')).toBe('m');
    expect(statusOn(after, '2027-01-09')).toBe('b');
    const record = nextRecord(after1, record1, after, { added: plan.add, cleared: plan.clear, today: TODAY });
    expect(record).toEqual({ '2027-01-08': 'b', '2027-01-09': 'b', '2027-01-10': 'b' });
  });
  it('a day I changed by hand since is mine: never cleared or changed, and dropped from the record', () => {
    const edited = applyBrush(after1, '2026-12-18', 'm');
    expect(stillImported(edited, record1, TODAY)).not.toHaveProperty('2026-12-18');
    const plan = reimportPlan(edited, record1, {}, window);
    expect(plan.clear).not.toContain('2026-12-18');
    expect(plan.add).toEqual({});
  });
  it('a trip cut short to an evening updates the imported day, and says what it was', () => {
    const plan = reimportPlan(after1, record1, { ...first, '2026-12-19': 'm' }, window);
    expect(plan.add).toEqual({ '2026-12-19': 'm' });
    expect(plan.changed).toEqual({ '2026-12-19': 'b' });
    expect(plan.clear).toEqual([]);
  });
  it('days that have passed are forgotten', () => {
    expect(stillImported(after1, record1, '2026-12-18')).toEqual({ '2026-12-18': 'b', '2026-12-19': 'b' });
  });
  it('marking free days: clearing an imported day in a month not filled in puts it back to not added yet', () => {
    const av = setMarkingMode({ days: { '2026-12-05': 'f' } }, 'free');
    const plan = reimportPlan(av, { days: {} }, { '2027-02-12': 'b', '2027-02-13': 'm' }, window);
    expect(plan.add).toEqual({ '2027-02-12': 'b', '2027-02-13': 'm' });
    const after = importAll(av, plan.add);
    const record = { days: nextRecord(av, { days: {} }, after, { added: plan.add, today: TODAY }) };
    const again = reimportPlan(after, record, {}, window);
    expect(again.clear).toEqual(['2027-02-12', '2027-02-13']);
    const cleared = clearDays(after, again.clear);
    expect(statusOn(cleared, '2027-02-12')).toBe('f'); // not answered: counts as free, flagged
    expect(cleared.days).toEqual(av.days);
  });
  it('a busy day that marked nothing (blank already means busy) isn\'t remembered', () => {
    const av = setMarkingMode({ days: { '2026-12-05': 'f', '2026-12-06': 'f' } }, 'free');
    // A Free pattern day can take an import; a blank day in a filled-in month can't.
    const after = importAll(av, { '2026-12-12': 'b' });
    expect(nextRecord(av, { days: {} }, after, { added: { '2026-12-12': 'b' }, today: TODAY })).toEqual({});
  });
});
