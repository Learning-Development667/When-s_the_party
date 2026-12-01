import { describe, it, expect } from 'vitest';
import { followProfile, healChanges, profileChanges, themeShown, undoChanges } from '../../src/lib/twoDevices.js';
import { applyDiff, availDiff } from '../../src/lib/availDiff.js';
import { groupCopy } from '../../src/lib/partyFold.js';
import { cleanAvailability, statusOn } from '../../src/lib/scoring.js';

const TODAY = '2026-12-01';

describe('beta round 2, two devices: the profile form only saves what changed', () => {
  const start = { name: 'Twin', day: '', month: '' };
  it('adding a birthday does not send the name (so a new name from the other phone stays)', () => {
    expect(profileChanges({ name: 'Twin', day: '4', month: '7' }, start, undefined)).toEqual({ birthday: { d: 4, m: 7 } });
  });
  it('a changed name is sent; spaces alone are not a change', () => {
    expect(profileChanges({ name: 'Tam', day: '', month: '' }, start, undefined)).toEqual({ displayName: 'Tam' });
    expect(profileChanges({ name: ' Twin ', day: '', month: '' }, start, undefined)).toEqual({});
  });
  it('clearing a birthday sends null, a new or removed photo is sent', () => {
    expect(profileChanges({ name: 'Twin', day: '', month: '' }, { name: 'Twin', day: '4', month: '7' }, undefined)).toEqual({ birthday: null });
    expect(profileChanges({ name: 'Twin', day: '', month: '' }, start, null)).toEqual({ photo: null });
    expect(profileChanges({ name: 'Twin', day: '', month: '' }, start, 'data:x')).toEqual({ photo: 'data:x' });
  });
  it('untouched boxes follow a change made on the other device; edited ones keep the edit', () => {
    // Name changed elsewhere, nothing touched here: the box follows.
    expect(followProfile({ name: 'Twin', day: '', month: '' }, start, { name: 'T', day: '', month: '' }))
      .toEqual({ form: { name: 'T', day: '', month: '' }, start: { name: 'T', day: '', month: '' } });
    // Birthday being typed here, name changed elsewhere: the name follows, the birthday stays.
    const next = followProfile({ name: 'Twin', day: '4', month: '' }, start, { name: 'T', day: '9', month: '9' });
    expect(next.form).toEqual({ name: 'T', day: '4', month: '' });
    expect(profileChanges(next.form, next.start, undefined)).toEqual({ birthday: null });
    // Name edited here: kept, and still sent.
    const mine = followProfile({ name: 'Tammy', day: '', month: '' }, start, { name: 'T', day: '', month: '' });
    expect(mine).toBeNull();
    // Nothing new: nothing to do.
    expect(followProfile({ name: 'Twin', day: '', month: '' }, start, start)).toBeNull();
  });
});

describe('beta round 2, two devices: Undo leaves the other device\'s newer marks alone', () => {
  const before = { days: {}, repeat: {} };
  const wrote = { 'days.2026-12-21': 'b' };
  it('puts a day back while it still holds what this device wrote', () => {
    const now = { days: { '2026-12-21': 'b' }, repeat: {} };
    expect(undoChanges(before, wrote, now)).toEqual({ diff: { 'days.2026-12-21': null }, skipped: [] });
  });
  it('leaves a day the other device has changed since (Busy here, then Maybe there)', () => {
    const now = { days: { '2026-12-21': 'm' }, repeat: {} };
    expect(undoChanges(before, wrote, now)).toEqual({ diff: {}, skipped: ['days.2026-12-21'] });
  });
  it('a change of several days: only the untouched ones go back', () => {
    const w = { 'days.2026-12-21': 'b', 'days.2026-12-22': 'b', 'repeat.5': 'b' };
    const now = { days: { '2026-12-21': 'b', '2026-12-22': 'e' }, repeat: {} };
    const r = undoChanges({ days: { '2026-12-22': 'm' }, repeat: { 5: 'm' } }, w, now);
    expect(r.diff).toEqual({ 'days.2026-12-21': null });
    expect(r.skipped.sort()).toEqual(['days.2026-12-22', 'repeat.5']);
  });
  it('a cleared day is restored only while it is still clear; whole patterns compare by value', () => {
    expect(undoChanges({ days: { '2026-12-21': 'b' } }, { 'days.2026-12-21': null }, { days: {} }).diff).toEqual({ 'days.2026-12-21': 'b' });
    expect(undoChanges({ days: { '2026-12-21': 'b' } }, { 'days.2026-12-21': null }, { days: { '2026-12-21': 'm' } }).diff).toEqual({});
    const c = { s: 'b', on: 1, off: 1, from: '2026-11-30' };
    expect(undoChanges({ cycle: {} }, { 'cycle.1': c }, { cycle: { 1: { ...c } } }).diff).toEqual({ 'cycle.1': null });
  });
});

describe('beta round 2, two devices: a group copy is brought up to date from the master', () => {
  it('days marked offline on one phone reach a group joined meanwhile on the other', () => {
    // The group copy was made from the master before the phone's busy days reached it.
    const copy = groupCopy(cleanAvailability({ days: { '2026-12-25': 'm' }, repeat: {} }, TODAY));
    const master = { days: { '2026-12-18': 'b', '2026-12-19': 'b', '2026-12-20': 'b', '2026-12-25': 'm' }, repeat: { 2: 'b' } };
    const diff = healChanges(master, copy, TODAY);
    expect(diff).toEqual({ 'days.2026-12-18': 'b', 'days.2026-12-19': 'b', 'days.2026-12-20': 'b', 'repeat.2': 'b' });
    const fixed = applyDiff(copy, diff);
    for (const d of ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-22']) expect(statusOn(fixed, d)).toBe('b');
  });
  it('an up to date copy needs nothing, even with party days folded in and old days left on it', () => {
    const master = { days: { '2026-12-10': 'm' }, repeat: {}, auto: { '2026-12-12': 'b' } };
    const copy = { ...groupCopy(cleanAvailability(master, TODAY)), updatedAt: 'x' };
    copy.days['2026-01-01'] = 'b'; // long gone: not worth a write
    expect(healChanges(master, copy, TODAY)).toEqual({});
  });
  it('the way I mark and removed marks are put right too', () => {
    const master = { mode: 'free', days: { '2026-12-14': 'f' }, repeat: {} };
    const copy = { days: { '2026-12-14': 'f', '2026-12-15': 'b' }, repeat: {} };
    expect(healChanges(master, copy, TODAY)).toEqual({ mode: 'free', 'days.2026-12-15': null });
    expect(availDiff(cleanAvailability(applyDiff(copy, healChanges(master, copy, TODAY)), TODAY), cleanAvailability(groupCopy(cleanAvailability(master, TODAY)), TODAY))).toEqual({});
  });
  it('a missing master (never marked anything) clears nothing it should not', () => {
    expect(healChanges(null, { days: {}, repeat: {} }, TODAY)).toEqual({});
  });
});

describe('beta round 2, two devices: Settings shows the synced Appearance', () => {
  it('the account\'s choice wins over this device\'s remembered one', () => {
    expect(themeShown('dark', 'system')).toBe('dark');
    expect(themeShown('system', 'light')).toBe('system');
    expect(themeShown(undefined, 'light')).toBe('light');
    expect(themeShown('purple', null)).toBe('system');
  });
});
