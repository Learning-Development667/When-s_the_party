// My dates are saved change by change (v1.12.60), so two phones can't overwrite each other.
import { describe, it, expect } from 'vitest';
import {
  availDiff, applyDiff, mergeDiffs, restorePaths, staleChanges, changeWrite, pendingFrom, valueAt,
} from '../../src/lib/availDiff.js';
import { cleanAvailability, applyBrush, setMarkingMode, setRepeat } from '../../src/lib/scoring.js';

const TODAY = '2026-12-01';
const clean = (av) => cleanAvailability(av, TODAY);
const DEL = '<delete>';

describe('working out a change', () => {
  it('lists only what changed, with null for removed', () => {
    const a = clean({ days: { '2026-12-12': 'b', '2026-12-13': 'm' }, repeat: { 2: 'b' } });
    const b = clean({ days: { '2026-12-13': 'm', '2026-12-14': 'e' }, repeat: { 2: 'm' }, mode: 'free' });
    expect(availDiff(a, b)).toEqual({ 'days.2026-12-12': null, 'days.2026-12-14': 'e', 'repeat.2': 'm', mode: 'free' });
    expect(availDiff(b, b)).toEqual({});
  });
  it('a cycle is one change, compared by value', () => {
    const c = { s: 'b', on: 3, off: 1, from: '2026-12-01' };
    const a = clean({ cycle: { 2: c } });
    expect(availDiff(a, clean({ cycle: { 2: { ...c } } }))).toEqual({});
    expect(availDiff(a, clean({ cycle: { 2: { ...c, off: 2 } } }))).toEqual({ 'cycle.2': { ...c, off: 2 } });
    expect(availDiff(a, clean({}))).toEqual({ 'cycle.2': null });
  });
  it('the party layer is never part of a change', () => {
    expect(availDiff(clean({ auto: { '2026-12-20': 'b' } }), clean({}))).toEqual({});
  });
});

describe('two phones, one account', () => {
  it('two changes made on the same starting point are both kept', () => {
    const start = clean({ days: { '2026-12-10': 'b' } });
    const phoneA = availDiff(start, applyBrush(start, '2026-12-12', 'b'));
    const phoneB = availDiff(start, applyBrush(start, '2026-12-14', 'b'));
    // The server applies each one in turn, field by field.
    const server = clean(applyDiff(applyDiff(start, phoneA), phoneB));
    expect(server.days).toEqual({ '2026-12-10': 'b', '2026-12-12': 'b', '2026-12-14': 'b' });
    // And the other order gives the same answer.
    expect(clean(applyDiff(applyDiff(start, phoneB), phoneA))).toEqual(server);
  });
  it('a change still waiting to send sits on top of the other phone\'s newer dates', () => {
    const mine = { 'days.2026-12-12': 'b' };
    const remote = clean({ days: { '2026-12-14': 'm' }, repeat: { 5: 'b' } });
    expect(clean(applyDiff(remote, mine))).toMatchObject({ days: { '2026-12-12': 'b', '2026-12-14': 'm' }, repeat: { 5: 'b' } });
  });
  it('clearing a day only clears that day', () => {
    const start = clean({ days: { '2026-12-12': 'b', '2026-12-13': 'b' } });
    const d = availDiff(start, applyBrush(start, '2026-12-12', 'clear'));
    expect(d).toEqual({ 'days.2026-12-12': null });
    const other = applyDiff(start, { 'days.2026-12-20': 'm' });
    expect(clean(applyDiff(other, d)).days).toEqual({ '2026-12-13': 'b', '2026-12-20': 'm' });
  });
  it('switching to marking free days and back is a change of a few fields, not the whole calendar', () => {
    const start = clean({ days: { '2026-12-12': 'b' }, repeat: { 2: 'b' } });
    const free = setMarkingMode(start, 'free');
    expect(availDiff(start, clean(free))).toEqual({ mode: 'free' });
    const withFree = clean(applyDiff(clean(free), { 'days.2026-12-16': 'f' }));
    expect(withFree.days['2026-12-16']).toBe('f');
    const back = clean(setMarkingMode(withFree, 'busy'));
    // Beta round 2: the Free mark stays, so switching back puts it back as it was.
    expect(availDiff(withFree, back)).toEqual({ mode: null });
  });
  it('later changes win when merged', () => {
    expect(mergeDiffs({ 'days.2026-12-12': 'b', 'repeat.1': 'm' }, { 'days.2026-12-12': null }, null))
      .toEqual({ 'days.2026-12-12': null, 'repeat.1': 'm' });
  });
});

describe('applying a change', () => {
  it('never changes the original', () => {
    const a = { days: { '2026-12-12': 'b' }, repeat: {}, auto: { '2026-12-20': 'b' } };
    const copy = JSON.parse(JSON.stringify(a));
    const b = applyDiff(a, { 'days.2026-12-12': null, 'days.2026-12-13': 'm', 'repeat.3': 'e', mode: 'free' });
    expect(a).toEqual(copy);
    expect(b).toEqual({ days: { '2026-12-13': 'm' }, repeat: { 3: 'e' }, auto: { '2026-12-20': 'b' }, mode: 'free' });
  });
  it('ignores anything that isn\'t days, patterns or the marking mode', () => {
    expect(applyDiff({}, { 'auto.2026-12-20': 'b', 'reason.x': 'Dentist' })).toEqual({});
  });
  it('works on a missing document', () => {
    expect(applyDiff(null, { 'days.2026-12-12': 'b' })).toEqual({ days: { '2026-12-12': 'b' } });
    expect(valueAt(null, 'days.2026-12-12')).toBe(null);
  });
});

describe('undo', () => {
  it('puts back only what the change touched', () => {
    const before = clean({ days: { '2026-12-12': 'b' }, repeat: { 2: 'm' } });
    const after = clean(setRepeat(applyBrush(before, '2026-12-13', 'm'), 2, null));
    const paths = Object.keys(availDiff(before, after));
    // Meanwhile the other phone marked the 20th.
    const now = applyDiff(after, { 'days.2026-12-20': 'b' });
    const undone = clean(applyDiff(now, restorePaths(before, paths)));
    expect(undone).toMatchObject({ days: { '2026-12-12': 'b', '2026-12-20': 'b' }, repeat: { 2: 'm' } });
  });
});

describe('tidying old entries', () => {
  it('removes days before yesterday and patterns that have ended, one by one', () => {
    const raw = {
      days: { '2026-11-01': 'b', '2026-11-30': 'm', '2026-12-05': 'b' },
      cycle: { 1: { s: 'b', on: 1, off: 0, from: '2026-10-05', until: '2026-11-16' }, 2: { s: 'b', on: 1, off: 1, from: '2026-10-06' } },
    };
    expect(staleChanges(raw, TODAY)).toEqual({ 'days.2026-11-01': null, 'cycle.1': null });
    expect(staleChanges(null, TODAY)).toEqual({});
  });
});

describe('the Firestore write', () => {
  it('lists exactly the fields it touches', () => {
    const cycle = { s: 'b', on: 3, off: 1, from: '2026-12-01' };
    const { data, fields } = changeWrite({ 'days.2026-12-12': 'b', 'days.2026-12-13': null, 'cycle.2': cycle, mode: null }, DEL, { updatedAt: 'now' });
    expect(data).toEqual({ updatedAt: 'now', days: { '2026-12-12': 'b', '2026-12-13': DEL }, cycle: { 2: cycle }, mode: DEL });
    expect(fields.sort()).toEqual(['cycle.2', 'days.2026-12-12', 'days.2026-12-13', 'mode', 'updatedAt']);
  });
});

describe('what a phone left unsent', () => {
  const base = clean({ days: { '2026-12-14': 'b' }, repeat: { 5: 'm' } });
  it('reads the current format', () => {
    expect(pendingFrom({ v: 2, diff: { 'days.2026-12-12': 'b' } }, base, clean)).toEqual({ 'days.2026-12-12': 'b' });
    expect(pendingFrom({ v: 2 }, base, clean)).toEqual({});
    expect(pendingFrom(null, base, clean)).toEqual({});
    expect(pendingFrom('junk', base, clean)).toEqual({});
  });
  it('takes only additions from an old whole copy, so it can\'t wipe newer dates', () => {
    // An old copy from days ago: it has the 12th, but not the 14th or Friday's pattern added since.
    const old = { days: { '2026-12-12': 'b' }, repeat: {} };
    expect(pendingFrom(old, base, clean)).toEqual({ 'days.2026-12-12': 'b' });
  });
});
