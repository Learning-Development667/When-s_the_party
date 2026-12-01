// Beta round 2 (item 14): importing the phone calendar again keeps days in step.
import { describe, it, expect } from 'vitest';
import { applyBrush, setMarkingMode, statusOn } from '../../src/lib/scoring.js';
import { clearDays, nextRecord, reimportPlan, saidNo, stillImported } from '../../src/lib/reimport.js';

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

  // Beta round 4 (R4-9): a day is only "nothing on now" if nothing at all is on it.
  it('never offers to clear or change a day just because its calendar or kind is switched off', () => {
    const everything = { ...first, '2027-01-08': 'm' };
    const switchedOff = { '2027-01-08': 'm' }; // the trip's calendar is off this time
    const plan = reimportPlan(after1, record1, switchedOff, { ...window, everything });
    expect(plan.clear).toEqual([]);
    expect(plan.add).toEqual({ '2027-01-08': 'm' });
    // An evening switched off makes a busy day look like a morning one: not a change.
    const plan2 = reimportPlan(after1, record1, { ...first, '2026-12-11': 'e' }, { ...window, everything: first });
    expect(plan2.add).toEqual({});
  });
  // Beta round 4 (R4-10): a no is remembered.
  it('remembers days set back to Free by hand, and days unticked, as capitals', () => {
    const handFree = applyBrush(after1, '2026-12-11', 'clear');
    expect(saidNo(handFree, record1, TODAY)).toEqual({ '2026-12-11': 'b' });
    expect(reimportPlan(handFree, record1, first, window).add).toEqual({});
    const record = nextRecord(handFree, record1, handFree, { skipped: { '2027-02-01': 'e' }, everything: first, today: TODAY });
    expect(record).toEqual({ '2026-12-11': 'B', '2026-12-17': 'b', '2026-12-18': 'b', '2026-12-19': 'b', '2027-02-01': 'E' });
    // A capital is read back as that status, and only offered again for a different one.
    expect(saidNo(handFree, { days: record }, TODAY)).toEqual({ '2026-12-11': 'b', '2027-02-01': 'e' });
    expect(reimportPlan(handFree, { days: record }, { '2027-02-01': 'e' }, window).add).toEqual({});
    expect(reimportPlan(handFree, { days: record }, { '2027-02-01': 'b' }, window).add).toEqual({ '2027-02-01': 'b' });
    // Ticked and brought in this time: a small letter again.
    const again = importAll(handFree, { '2027-02-01': 'b' });
    expect(nextRecord(handFree, { days: record }, again, { added: { '2027-02-01': 'b' }, today: TODAY })['2027-02-01']).toBe('b');
    // Past days are forgotten.
    expect(saidNo(handFree, { days: record }, '2027-01-01')).toEqual({ '2027-02-01': 'e' });
  });
});
