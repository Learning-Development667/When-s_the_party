import { describe, it, expect } from 'vitest';
import {
  statusOn, valueOf, levelOf, normalizeFilters, activeFilterCount, daysFilterName, answeredForAll, unansweredIds, quietFamilyDay, applyBrush, setMarkingMode, setCycle, weeklyOn, setRepeat, autoFromParties, isAutoDay, sameMap, scoreDay, scoreRange, topDates, bestMonths, dayLabel, peopleLine, passesFilters, cleanAvailability, hasAnyDates, DEFAULT_FILTERS,
} from '../../src/lib/scoring.js';
import { addDays, rollingMonths } from '../../src/lib/dates.js';

const members = ['a', 'b', 'c', 'd', 'e'].map((uid) => ({ uid }));
const SAT = '2027-01-09'; // Saturday
const TUE = '2027-01-12'; // Tuesday

describe('status and value', () => {
  it('an explicit day beats a repeating weekday', () => {
    const av = { days: { [TUE]: 'f' }, repeat: { 2: 'b' } };
    expect(statusOn(av, TUE)).toBe('f');
    expect(statusOn(av, '2027-01-19')).toBe('b');
    expect(statusOn(av, SAT)).toBe('f');
    expect(statusOn(null, SAT)).toBe('f');
  });
  it('free 1, maybe 0.5, busy 0', () => {
    expect(valueOf('f')).toBe(1);
    expect(valueOf('m')).toBe(0.5);
    expect(valueOf('b')).toBe(0);
  });
  it('evening only counts as free only when the Evening filter is on', () => {
    expect(valueOf('e', false)).toBe(0.5);
    expect(valueOf('e', true)).toBe(1);
  });
  it('colour bands', () => {
    expect(levelOf(100, true)).toBe('best');
    expect(levelOf(90, false)).toBe('good');
    expect(levelOf(80, false)).toBe('good');
    expect(levelOf(79, false)).toBe('ok');
    expect(levelOf(60, false)).toBe('ok');
    expect(levelOf(59, false)).toBe('low');
    // People first: 3 of 4 free is nearly everyone, 1 of 2 is not.
    expect(levelOf(75, false, 1, 4)).toBe('good');
    expect(levelOf(67, false, 1, 3)).toBe('good');
    expect(levelOf(50, false, 1, 2)).toBe('low');
    expect(levelOf(50, false, 2, 4)).toBe('low');
  });
});

describe('scoreDay', () => {
  it('counts members with no dates as free and flags them', () => {
    const s = scoreDay(members, { a: { days: { [SAT]: 'b' }, repeat: {} } }, SAT);
    expect(s.pct).toBe(80);
    expect(s.level).toBe('good');
    expect(s.busy.map((x) => x.uid)).toEqual(['a']);
    expect(s.free).toHaveLength(4);
    expect(s.free.every((x) => x.noDates)).toBe(true);
  });
  it('everyone free is 100% and "best"', () => {
    const s = scoreDay(members, {}, SAT);
    expect(s.everyoneFree).toBe(true);
    expect(s.level).toBe('best');
  });
  it('3 of 4 free is green, and the soonest week wins a tie', () => {
    const four = ['a', 'b', 'c', 'd'].map((uid) => ({ uid }));
    const av = { a: { days: {} }, b: { days: {} }, c: { days: {} }, d: { days: { '2027-01-29': 'b', '2027-03-27': 'b' } } };
    const fri = scoreDay(four, av, '2027-01-29');
    expect(fri.level).toBe('good');
    const byDay = { '2027-01-29': { ...fri, pass: true }, '2027-03-27': { ...scoreDay(four, av, '2027-03-27'), pass: true } };
    expect(topDates(byDay, { from: '2027-01-01' })[0].ymd).toBe('2027-01-29');
  });
  it('a maybe stops it being "everyone free"', () => {
    const s = scoreDay(members, { a: { days: { [SAT]: 'm' }, repeat: {} } }, SAT);
    expect(s.pct).toBe(90);
    expect(s.everyoneFree).toBe(false);
    expect(s.level).toBe('good');
  });
  it('evening only moves from maybe to free with the Evening filter', () => {
    const av = { a: { days: { [SAT]: 'e' }, repeat: {} } };
    expect(scoreDay(members, av, SAT).pct).toBe(90);
    expect(scoreDay(members, av, SAT).maybe).toHaveLength(1);
    const eve = scoreDay(members, av, SAT, { evening: true });
    expect(eve.pct).toBe(100);
    expect(eve.everyoneFree).toBe(true);
  });
});

describe('filters', () => {
  const av = { a: { days: { [SAT]: 'b' }, repeat: {} } };
  it('weekends only', () => {
    expect(passesFilters(SAT, scoreDay(members, av, SAT), { ...DEFAULT_FILTERS, weekends: true })).toBe(true);
    expect(passesFilters(TUE, scoreDay(members, av, TUE), { ...DEFAULT_FILTERS, weekends: true })).toBe(false);
  });
  it('date range', () => {
    const f = { ...DEFAULT_FILTERS, from: '2027-01-10', to: '2027-01-31' };
    expect(passesFilters(SAT, scoreDay(members, av, SAT), f)).toBe(false);
    expect(passesFilters(TUE, scoreDay(members, av, TUE), f)).toBe(true);
  });
  it('must-have people: only days where they are free', () => {
    const f = { ...DEFAULT_FILTERS, mustHave: ['a'] };
    expect(passesFilters(SAT, scoreDay(members, av, SAT), f)).toBe(false);
    expect(passesFilters(TUE, scoreDay(members, av, TUE), f)).toBe(true);
  });
  it('a must-have person who is evening only passes when Evening is on', () => {
    const eveAv = { a: { days: { [SAT]: 'e' }, repeat: {} } };
    const f = { ...DEFAULT_FILTERS, mustHave: ['a'] };
    expect(passesFilters(SAT, scoreDay(members, eveAv, SAT), f)).toBe(false);
    expect(passesFilters(SAT, scoreDay(members, eveAv, SAT, { evening: true }), { ...f, evening: true })).toBe(true);
  });
});

describe('recommendations', () => {
  const months = rollingMonths('2027-01-01', 3);
  const days = months.flatMap((m) => m.days);
  // Everyone is busy every weekday in January; February is wide open.
  const busyWeekdays = { repeat: { 1: 'b', 2: 'b', 3: 'b', 4: 'b', 5: 'b' }, days: {} };
  const availability = { a: busyWeekdays, b: busyWeekdays, c: busyWeekdays };
  for (const d of months[1].days.concat(months[2].days)) {
    for (const u of ['a', 'b', 'c']) availability[u] = { ...availability[u], days: { ...availability[u].days, [d]: 'f' } };
  }
  const { byDay, counted, total } = scoreRange(members, availability, days, DEFAULT_FILTERS, '2027-01-01');

  it('reports how many members the result is based on', () => {
    expect(counted).toBe(3);
    expect(total).toBe(5);
  });
  it('top dates are the highest scores, never today or the past, max two per week', () => {
    const top = topDates(byDay, { from: '2027-01-01' });
    expect(top).toHaveLength(5);
    expect(top.every((s) => s.pct === 100)).toBe(true);
    // Fri 8 Jan is busy, and 2 and 3 Jan are within a week: so the first Saturday after a week's notice.
    expect(top[0].ymd).toBe('2027-01-09');
    const weeks = {};
    for (const s of top) { const k = s.ymd.slice(0, 8) + Math.floor((+s.ymd.slice(8) + 3) / 7); weeks[k] = (weeks[k] || 0) + 1; }
    expect(Math.max(...Object.values(weeks))).toBeLessThanOrEqual(2);
  });
  it('ranks months by the share of great days, sooner first on a tie (not by length)', () => {
    const ranked = bestMonths(months, byDay);
    expect(ranked[0].key).toBe('2027-02'); // every day, and sooner than March
    expect(ranked[1].key).toBe('2027-03');
    expect(ranked[2].key).toBe('2027-01');
  });
  it('filters remove days from recommendations', () => {
    const r = scoreRange(members, availability, days, { ...DEFAULT_FILTERS, weekends: true }, '2027-01-01');
    const top = topDates(r.byDay, { from: '2027-01-01', limit: 50, perWeek: 7 });
    expect(top.every((s) => [0, 6].includes(new Date(s.ymd + 'T12:00:00Z').getUTCDay()))).toBe(true);
  });
});

describe('cleaning', () => {
  it('drops past dates, junk values and pointless overrides', () => {
    const av = cleanAvailability({
      days: { '2020-01-01': 'b', '2027-01-09': 'b', '2027-01-10': 'dentist', '2027-01-11': 'f', '2027-01-12': 'f', nope: 'b' },
      repeat: { 2: 'b', 9: 'b', 3: 'x' },
    }, '2026-11-28');
    expect(av.days).toEqual({ '2027-01-09': 'b', '2027-01-12': 'f' });
    expect(av.repeat).toEqual({ 2: 'b' });
    expect(av.auto).toEqual({});
    expect(hasAnyDates(av)).toBe(true);
    expect(hasAnyDates({ days: {}, repeat: {} })).toBe(false);
  });
});

describe('painting days', () => {
  const empty = { days: {}, repeat: {} };
  it('tap sets, tap again clears', () => {
    const once = applyBrush(empty, SAT, 'b', { toggle: true });
    expect(once.days).toEqual({ [SAT]: 'b' });
    expect(applyBrush(once, SAT, 'b', { toggle: true }).days).toEqual({});
    expect(once.auto).toEqual({});
    expect(applyBrush(once, SAT, 'm', { toggle: true }).days).toEqual({ [SAT]: 'm' });
  });
  it('dragging a range never toggles', () => {
    const once = applyBrush(empty, SAT, 'b');
    expect(applyBrush(once, SAT, 'b').days).toEqual({ [SAT]: 'b' });
  });
  it('clearing a repeating day stores a free override, and re-busying removes it', () => {
    const everyTuesday = setRepeat(empty, 2, 'b');
    expect(statusOn(everyTuesday, TUE)).toBe('b');
    const freed = applyBrush(everyTuesday, TUE, 'clear');
    expect(freed.days).toEqual({ [TUE]: 'f' });
    expect(statusOn(freed, TUE)).toBe('f');
    expect(applyBrush(freed, TUE, 'b').days).toEqual({});
  });
  it('removing a repeat tidies its overrides', () => {
    const everyTuesday = setRepeat(empty, 2, 'b');
    const freed = applyBrush(everyTuesday, TUE, 'clear');
    expect(setRepeat(freed, 2, null)).toEqual({ days: {}, repeat: {}, auto: {} });
  });
});

describe('parties make me busy in my other calendars', () => {
  const parties = [
    { status: 'confirmed', date: SAT, votes: { me: 'going', sam: 'cant' } },
    { status: 'confirmed', date: TUE, votes: { me: 'maybe' } },
    { status: 'proposed', date: '2027-01-20', votes: { me: 'going' } },
    { status: 'confirmed', date: '2027-01-23', votes: { sam: 'going' } },
    { status: 'confirmed', date: '2020-01-01', votes: { me: 'going' } },
  ];
  const auto = autoFromParties(parties, 'me', '2027-01-01');
  it('going to a confirmed party is busy, maybe is maybe, nothing else counts', () => {
    expect(auto).toEqual({ [SAT]: 'b', [TUE]: 'm' });
  });
  it('going beats maybe when two parties share a day', () => {
    const two = autoFromParties([{ status: 'confirmed', date: SAT, votes: { me: 'maybe' } }, { status: 'confirmed', date: SAT, votes: { me: 'going' } }], 'me', '2027-01-01');
    expect(two).toEqual({ [SAT]: 'b' });
  });
  it('shows up in my status, under anything I marked myself', () => {
    const av = { days: {}, repeat: {}, auto };
    expect(statusOn(av, SAT)).toBe('b');
    expect(isAutoDay(av, SAT)).toBe(true);
    expect(scoreDay([{ uid: 'me' }], { me: av }, SAT).busy).toHaveLength(1);
    const mine = applyBrush(av, SAT, 'm');
    expect(statusOn(mine, SAT)).toBe('m');
    expect(isAutoDay(mine, SAT)).toBe(false);
  });
  it('I can free up a party day, and it survives a clean', () => {
    const av = { days: {}, repeat: {}, auto };
    const freed = applyBrush(av, SAT, 'clear');
    expect(freed.days).toEqual({ [SAT]: 'f' });
    expect(statusOn(freed, SAT)).toBe('f');
    expect(cleanAvailability(freed, '2027-01-01').days).toEqual({ [SAT]: 'f' });
    // Marking it busy again just falls back to the party.
    expect(applyBrush(freed, SAT, 'b').days).toEqual({});
  });
  it('party days alone do not count as "has added dates"', () => {
    expect(hasAnyDates({ days: {}, repeat: {}, auto })).toBe(false);
  });
  it('junk in the party layer is dropped', () => {
    expect(cleanAvailability({ days: {}, repeat: {}, auto: { [SAT]: 'b', nope: 'b', [TUE]: 'Dentist', '2020-01-01': 'b' } }, '2027-01-01').auto).toEqual({ [SAT]: 'b' });
  });
  it('compares maps', () => {
    expect(sameMap({ a: 'b' }, { a: 'b' })).toBe(true);
    expect(sameMap({ a: 'b' }, { a: 'm' })).toBe(false);
    expect(sameMap({}, undefined)).toBe(true);
  });
});

describe('marking free days instead of busy days', () => {
  const FRI = '2030-01-04'; const SAT = '2030-01-05'; const SUN = '2030-01-06';
  const today = '2030-01-01';
  it('a blank day is busy once something is marked, and free before that for everyone else', () => {
    const none = setMarkingMode({ days: {}, repeat: {}, auto: {} }, 'free');
    expect(none.mode).toBe('free');
    expect(statusOn(none, SAT)).toBe('f');
    expect(statusOn(none, SAT, { own: true })).toBe('b');
    const marked = applyBrush(none, FRI, 'clear', { toggle: true });
    expect(marked.days[FRI]).toBe('f');
    expect(statusOn(marked, FRI)).toBe('f');
    expect(statusOn(marked, SAT)).toBe('b');
  });
  it('tapping a free day again puts it back to busy', () => {
    let av = setMarkingMode({ days: {}, repeat: {}, auto: {} }, 'free');
    av = applyBrush(av, FRI, 'clear', { toggle: true });
    av = applyBrush(av, FRI, 'clear', { toggle: true });
    expect(av.days[FRI]).toBeUndefined();
    expect(av.mode).toBe('free');
  });
  it('the Busy brush on a blank day adds nothing in a month already filled in, Maybe and Evening still mark', () => {
    let av = setMarkingMode({ days: {}, repeat: {}, auto: {} }, 'free');
    av = applyBrush(av, addDays(FRI, 7), 'clear'); // fills in that month
    av = applyBrush(av, FRI, 'b', { toggle: true });
    expect(av.days[FRI]).toBeUndefined();
    expect(statusOn(av, FRI)).toBe('b');
    av = applyBrush(av, SAT, 'e', { toggle: true });
    expect(statusOn(av, SAT)).toBe('e');
  });
  it('a weekly free day works, and a single day can still be made busy', () => {
    let av = setMarkingMode({ days: {}, repeat: {}, auto: {} }, 'free');
    av = setRepeat(av, 5, 'f');
    expect(av.repeat['5']).toBe('f');
    expect(statusOn(av, FRI)).toBe('f');
    expect(statusOn(av, SUN)).toBe('b');
    av = applyBrush(av, FRI, 'b');
    expect(statusOn(av, FRI)).toBe('b');
  });
  it('is kept by cleaning, and switching back to busy days drops free-only marks', () => {
    let av = setMarkingMode({ days: {}, repeat: {}, auto: {} }, 'free');
    av = applyBrush(av, FRI, 'clear');
    av = setRepeat(av, 6, 'f');
    expect(cleanAvailability(av, today).mode).toBe('free');
    expect(cleanAvailability(av, today).days[FRI]).toBe('f');
    const back = setMarkingMode(av, 'busy');
    expect(back.mode).toBeUndefined();
    expect(back.days[FRI]).toBeUndefined();
    expect(back.repeat['6']).toBeUndefined();
    expect(statusOn(back, SAT)).toBe('f');
  });
  it('scores the group: someone who marked only Friday counts as busy on Saturday', () => {
    let av = setMarkingMode({ days: {}, repeat: {}, auto: {} }, 'free');
    av = applyBrush(av, FRI, 'clear');
    const members = [{ uid: 'a' }, { uid: 'b' }];
    const availability = { a: av, b: { days: {}, repeat: {} } };
    expect(scoreDay(members, availability, FRI).pct).toBe(100);
    expect(scoreDay(members, availability, SAT).pct).toBe(50);
  });
  it('busy mode behaves as before', () => {
    let av = { days: {}, repeat: { 6: 'b' }, auto: {} };
    av = applyBrush(av, SAT, 'b', { toggle: true });
    expect(av.days[SAT]).toBe('f');
    av = applyBrush(av, FRI, 'clear', { toggle: true });
    expect(av.days[FRI]).toBeUndefined();
    expect(cleanAvailability({ days: { [FRI]: 'f' }, repeat: {}, mode: 'busy' }, today)).toEqual({ days: {}, repeat: {}, auto: {} });
  });
});

describe('repeating cycles (busy 3 weeks, free the 4th)', () => {
  // Tuesdays from 1 December 2026
  const TUE = ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29', '2027-01-05', '2027-01-12', '2027-01-19'];
  const base = { days: {}, repeat: {}, auto: {} };
  it('Evening only for 3 weeks, then free for 1, starting a chosen Tuesday, repeating', () => {
    const av = setCycle(base, 2, { s: 'e', on: 3, off: 1, from: '2026-12-01' });
    expect(TUE.map((d) => statusOn(av, d))).toEqual(['e', 'e', 'e', 'f', 'e', 'e', 'e', 'f']);
  });
  it('nothing before the start date, and other weekdays untouched', () => {
    const av = setCycle(base, 2, { s: 'b', on: 3, off: 1, from: '2026-12-15' });
    expect(statusOn(av, '2026-12-08')).toBe('f');
    expect(statusOn(av, '2026-12-15')).toBe('b');
    expect(statusOn(av, '2026-12-16')).toBe('f');
  });
  it('a single day can still be changed by tapping it', () => {
    let av = setCycle(base, 2, { s: 'b', on: 3, off: 1, from: '2026-12-01' });
    av = applyBrush(av, '2026-12-08', 'clear');
    expect(statusOn(av, '2026-12-08')).toBe('f');
    expect(statusOn(av, '2026-12-15')).toBe('b');
  });
  it('every week and a cycle replace each other on the same weekday', () => {
    let av = setRepeat(base, 2, 'b');
    av = setCycle(av, 2, { s: 'e', on: 2, off: 2, from: '2026-12-01' });
    expect(av.repeat['2']).toBeUndefined();
    expect(av.cycle['2'].s).toBe('e');
    av = setRepeat(av, 2, 'm');
    expect(av.cycle).toBeUndefined();
    expect(weeklyOn(av, '2026-12-22')).toBe('m');
  });
  it('cleaning keeps a good cycle and drops broken ones', () => {
    const av = cleanAvailability({ days: {}, repeat: { 2: 'b' }, cycle: {
      2: { s: 'e', on: 3, off: 1, from: '2026-12-01' },
      3: { s: 'b', on: 0, off: 1, from: '2026-12-02' },
      4: { s: 'b', on: 2, off: 1, from: '2026-12-01' }, // not a Thursday
    } }, '2026-11-28');
    expect(av.cycle).toEqual({ 2: { s: 'e', on: 3, off: 1, from: '2026-12-01' } });
    expect(av.repeat['2']).toBeUndefined();
  });
  it('works when marking free days too ("free every other Friday")', () => {
    let av = setMarkingMode(base, 'free');
    av = setCycle(av, 5, { s: 'f', on: 1, off: 1, from: '2026-12-04' });
    expect(['2026-12-04', '2026-12-11', '2026-12-18'].map((d) => statusOn(av, d))).toEqual(['f', 'b', 'f']);
    expect(setMarkingMode(av, 'busy').cycle).toBeUndefined();
  });
});

describe('repeating patterns with an end date', () => {
  const base = { days: {}, repeat: {}, auto: {} };
  it('busy every Tuesday until the end of March, then free again', () => {
    const av = setCycle(base, 2, { s: 'b', on: 1, off: 0, from: '2026-12-01', until: '2027-03-30' });
    expect(['2026-12-01', '2027-01-12', '2027-03-30'].map((d) => statusOn(av, d))).toEqual(['b', 'b', 'b']);
    expect(statusOn(av, '2027-04-06')).toBe('f');
    expect(av.cycle['2'].until).toBe('2027-03-30');
  });
  it('a some-weeks cycle stops at its end date too', () => {
    const av = setCycle(base, 2, { s: 'e', on: 1, off: 1, from: '2026-12-01', until: '2026-12-15' });
    expect(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'].map((d) => statusOn(av, d))).toEqual(['e', 'f', 'e', 'f', 'f']);
  });
  it('cycleOnFor is off after the end date and every week when off is 0', async () => {
    const { cycleOnFor } = await import('../../src/lib/scoring.js');
    const c = { s: 'b', on: 1, off: 0, from: '2026-12-01', until: '2027-01-05' };
    expect(cycleOnFor(c, '2026-12-29')).toBe(true);
    expect(cycleOnFor(c, '2027-01-05')).toBe(true);
    expect(cycleOnFor(c, '2027-01-12')).toBe(false);
    expect(cycleOnFor({ ...c, until: undefined }, '2028-06-06')).toBe(true);
  });
  it('an end date before the start is ignored, and removing it keeps the pattern going', () => {
    let av = setCycle(base, 2, { s: 'b', on: 1, off: 0, from: '2026-12-01', until: '2026-11-03' });
    expect(av.cycle['2'].until).toBeUndefined();
    av = setCycle(base, 2, { s: 'b', on: 1, off: 0, from: '2026-12-01', until: '2027-01-05' });
    av = setCycle(av, 2, { ...av.cycle['2'], until: null });
    expect(av.cycle['2'].until).toBeUndefined();
    expect(statusOn(av, '2027-06-01')).toBe('b');
  });
  it('cleaning keeps a good end date, drops a broken one and drops patterns that have ended', () => {
    const av = cleanAvailability({ days: {}, repeat: {}, cycle: {
      2: { s: 'b', on: 1, off: 0, from: '2026-12-01', until: '2027-03-30' },
      3: { s: 'm', on: 1, off: 0, from: '2026-10-07', until: '2026-11-04' }, // ended before today
      4: { s: 'e', on: 2, off: 1, from: '2026-12-03', until: 'soon' },
      5: { s: 'b', on: 1, off: -1, from: '2026-12-04' },
    } }, '2026-12-01');
    expect(av.cycle).toEqual({
      2: { s: 'b', on: 1, off: 0, from: '2026-12-01', until: '2027-03-30' },
      4: { s: 'e', on: 2, off: 1, from: '2026-12-03' },
    });
  });
  it('when marking free days, a free pattern with an end date only covers its own months', async () => {
    const { freeCoverage } = await import('../../src/lib/scoring.js');
    let av = setMarkingMode(base, 'free');
    av = setCycle(av, 5, { s: 'f', on: 1, off: 0, from: '2026-12-04', until: '2027-02-26' });
    expect([...freeCoverage(av)]).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(statusOn(av, '2027-02-12')).toBe('f');
    expect(statusOn(av, '2027-02-13')).toBe('b'); // a blank day in a covered month
    expect(statusOn(av, '2027-03-13')).toBe('f'); // March: not filled in, so not busy for the group
  });
});

describe('half days (AM free, PM free)', () => {
  it('count as half, and the Evening filter treats them sensibly', () => {
    expect(valueOf('a')).toBe(0.5);
    expect(valueOf('e')).toBe(0.5);
    expect(valueOf('e', true)).toBe(1);
    expect(valueOf('a', true)).toBe(0);
  });
  it('can be marked, repeated and kept by cleaning', () => {
    let av = applyBrush({ days: {}, repeat: {}, auto: {} }, '2030-01-04', 'a');
    av = setRepeat(av, 2, 'a');
    const clean = cleanAvailability(av, '2030-01-01');
    expect(clean.days['2030-01-04']).toBe('a');
    expect(clean.repeat['2']).toBe('a');
  });
});

describe('marking free days only covers the months marked', () => {
  it('counts blank days as busy only in the months marked, and free elsewhere', async () => {
    const { statusOn, freeCoverage } = await import('../../src/lib/scoring.js');
    const av = { mode: 'free', days: { '2026-12-05': 'f', '2026-12-12': 'e', '2027-07-17': 'f' } };
    expect([...freeCoverage(av)]).toEqual(['2026-12', '2027-07']);
    // One mark in July doesn't make January to June busy.
    expect(statusOn(av, '2027-03-13')).toBe('f');
    expect(statusOn(av, '2027-07-18')).toBe('b');
    expect(statusOn(av, '2026-12-05')).toBe('f');
    expect(statusOn(av, '2026-12-06')).toBe('b');
    expect(statusOn(av, '2027-01-10')).toBe('f');
    // In my own editing view, blank days stay busy-looking everywhere.
    expect(statusOn(av, '2027-01-10', { own: true })).toBe('b');
  });
  it('says where an unmarked day stands: unset in months not filled in, blank in months that are', async () => {
    const { markSource } = await import('../../src/lib/scoring.js');
    const av = { mode: 'free', days: { '2026-12-05': 'f' }, repeat: {}, auto: { '2027-02-06': 'b' } };
    expect(markSource(av, '2026-12-05')).toBe('hand');
    expect(markSource(av, '2026-12-06')).toBe('blank');
    expect(markSource(av, '2027-01-14')).toBe('unset');
    expect(markSource(av, '2027-02-06')).toBe('party');
    expect(markSource({ days: {}, repeat: {} }, '2027-01-14')).toBe('blank'); // marking busy days: blank is free
    expect(markSource({ mode: 'free', days: {}, repeat: { 6: 'f' } }, '2027-01-14')).toBe('blank'); // a free pattern covers every month
  });
  it('a Busy mark in a month not filled in is kept, so the group sees that one day as busy', () => {
    let av = { mode: 'free', days: { '2026-12-05': 'f' }, repeat: {}, auto: {} };
    av = applyBrush(av, '2027-01-14', 'b', { toggle: true });
    expect(av.days['2027-01-14']).toBe('b');
    expect(statusOn(av, '2027-01-14')).toBe('b');
    expect(statusOn(av, '2027-01-15')).toBe('f'); // the rest of January is still unanswered
    av = applyBrush(av, '2027-01-14', 'b', { toggle: true });
    expect(av.days['2027-01-14']).toBeUndefined();
    // In a month that is filled in, blank already means busy, so nothing extra is stored.
    expect(applyBrush(av, '2026-12-06', 'b').days['2026-12-06']).toBeUndefined();
  });
  it('a calendar import can mark days in months not filled in, but not blank days in filled-in months', async () => {
    const { importableDay } = await import('../../src/lib/scoring.js');
    const av = { mode: 'free', days: { '2026-12-05': 'f' }, repeat: {}, auto: {} };
    expect(importableDay(av, '2026-12-06')).toBe(false);
    expect(importableDay(av, '2026-12-05')).toBe(false);
    expect(importableDay(av, '2027-01-14')).toBe(true);
    expect(importableDay(av, '2027-01-14', 'b')).toBe(true);
    expect(importableDay(av, '2027-01-14', 'e')).toBe(false); // would fill in January and make the rest busy
  });
  it('a weekly pattern covers every month', async () => {
    const { statusOn } = await import('../../src/lib/scoring.js');
    const av = { mode: 'free', days: { '2026-12-05': 'f' }, repeat: { 6: 'f' } };
    expect(statusOn(av, '2027-03-10')).toBe('b');
  });
});

// Built from the groups the user group test set up: what a sensible person would pick.
describe('real groups', () => {
  const ppl = (...ids) => ids.map((uid) => ({ uid }));
  const run = (members, av, opts = {}) => {
    const days = rollingMonths('2026-11-30', 13).flatMap((m) => m.days);
    const { byDay } = scoreRange(members, av, days, opts.filters || DEFAULT_FILTERS, '2026-11-30');
    return { byDay, top: topDates(byDay, { from: '2026-11-30', notice: opts.notice ?? 7 }) };
  };
  it('busy-day markers: the best date is a Friday or Saturday with notice, not a weekday this week', () => {
    const { top } = run(ppl('m', 's', 'd', 'j'), {
      m: { days: { '2026-12-12': 'b', '2026-12-19': 'b' } }, s: { days: { '2026-12-11': 'b' } },
      d: { days: { '2026-12-18': 'b' } }, j: { days: { '2026-12-13': 'b' } },
    });
    expect(top[0].ymd >= '2026-12-07').toBe(true);
    expect(top.every((s) => [5, 6].includes(new Date(s.ymd + 'T12:00:00Z').getUTCDay()))).toBe(true);
    // Fri 25 Dec, Sat 26 Dec and Fri 1 Jan are free only because nobody marked them: family days go last.
    expect(top[0].ymd).toBe('2027-01-02');
    expect(top.some((s) => ['2026-12-24', '2026-12-25', '2026-12-26', '2027-01-01'].includes(s.ymd))).toBe(false);
  });
  it('a green day beats an amber one with the same percentage, and days most can\'t do are never listed', () => {
    const all = (except) => ({ days: Object.fromEntries(rollingMonths('2026-11-30', 13).flatMap((m) => m.days).filter((d) => !except[d]).map((d) => [d, 'b']).concat(Object.entries(except).filter(([, v]) => v !== 'f')) ) });
    const { top } = run(ppl('a', 'b', 'c', 'd'), {
      a: { days: { '2026-12-01': 'b' } }, b: { days: { '2026-12-01': 'b' } },
      c: all({ '2027-01-16': 'm', '2027-01-30': 'f' }), d: all({ '2027-01-16': 'm' }),
    });
    expect(top[0].ymd).toBe('2027-01-30'); // 3 of 4 free, green
    expect(top[0].level).toBe('good');
    expect(top.some((s) => s.level === 'low')).toBe(false);
  });
  it('the week limit never swaps an everyone-free day for a worse one', () => {
    const { top } = run(ppl('a', 'b', 'c'), {
      a: { days: Object.fromEntries(rollingMonths('2026-11-30', 13).flatMap((m) => m.days).filter((d) => d < '2026-12-21' || d > '2026-12-27').map((d) => [d, 'b'])) },
      b: { days: { '2027-01-02': 'b' } }, c: { days: {} },
    }, { notice: 0 });
    expect(top.length).toBe(5);
    expect(top.every((s) => s.level === 'best')).toBe(true);
  });
  it('3 of 4 free reads as nearly everyone, and the words follow the people', () => {
    const four = ppl('a', 'b', 'c', 'd');
    const day = '2027-01-16';
    const s = (st) => scoreDay(four, Object.fromEntries(st.map((v, i) => [['a', 'b', 'c', 'd'][i], { days: v === 'f' ? { '2027-01-01': 'b' } : { [day]: v } }])), day);
    expect(dayLabel(s(['f', 'f', 'f', 'b']))).toBe('Nearly everyone free');
    expect(dayLabel(s(['f', 'f', 'b', 'b']))).toBe('Half can make it');
    expect(dayLabel(s(['f', 'b', 'b', 'b']))).toBe('Most can\'t make it');
    expect(dayLabel(s(['m', 'm', 'm', 'm']))).toBe('Nobody busy, some maybes');
    expect(peopleLine(s(['f', 'f', 'e', 'b']))).toBe('2 of 4 free, 1 PM free, 1 busy');
  });
  it('someone who hasn\'t answered for a day is flagged, not quietly counted as a yes', () => {
    const s = scoreDay(ppl('y', 'a'), { y: { mode: 'free', days: { '2026-12-04': 'f' } }, a: { days: { '2026-12-25': 'b' } } }, '2027-03-13');
    expect(s.everyoneFree).toBe(true);
    expect(s.unanswered).toBe(1);
    expect(peopleLine(s)).toBe('1 of 2 free, 1 hasn\'t added dates');
  });
  it('best months: today and the past don\'t count, and a month with one day left can\'t top the list', () => {
    const months = rollingMonths('2026-11-30', 4);
    const days = months.flatMap((m) => m.days);
    const { byDay } = scoreRange(ppl('a', 'b'), { a: { days: { '2026-12-01': 'b' } }, b: { days: {} } }, days, DEFAULT_FILTERS, '2026-11-30');
    const ranked = bestMonths(months, byDay, { from: '2026-11-30' });
    expect(ranked.find((r) => r.key === '2026-11')).toBe(undefined);
    expect(ranked[0].key).toBe('2027-01');
  });
});


describe('family days, filters and who has answered', () => {
  const ppl = (...ids) => ids.map((uid) => ({ uid }));
  const days = rollingMonths('2026-11-30', 13).flatMap((m) => m.days);
  const busy = (list) => ({ days: Object.fromEntries(list.map((d) => [d, 'b'])) });
  it('a group busy on 11 to 20 December never gets Boxing Day as the best date', () => {
    const fred = busy(['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-18', '2026-12-19', '2026-12-20']);
    const av = { f: fred, g: fred, h: { days: {} }, i: { days: {} } };
    const { byDay } = scoreRange(ppl('f', 'g', 'h', 'i'), av, days, DEFAULT_FILTERS, '2026-11-30');
    const top = topDates(byDay, { from: '2026-11-30' });
    expect(top[0].ymd).not.toBe('2026-12-26');
    expect(top.map((s) => s.ymd)).not.toContain('2026-12-25');
    expect(quietFamilyDay(byDay['2026-12-26'])).toBe(true);
    // New Year's Eve is a real party night, so it isn't pushed back.
    expect(quietFamilyDay(byDay['2026-12-31'])).toBe(false);
  });
  it('a family day people marked Free on purpose keeps its place', () => {
    const av = Object.fromEntries(['a', 'b', 'c'].map((u) => [u, { mode: 'free', days: { '2026-12-26': 'f', '2027-01-09': 'f' } }]));
    const { byDay } = scoreRange(ppl('a', 'b', 'c'), av, days, DEFAULT_FILTERS, '2026-11-30');
    expect(quietFamilyDay(byDay['2026-12-26'])).toBe(false);
    expect(topDates(byDay, { from: '2026-11-30' })[0].ymd).toBe('2026-12-26');
  });
  it('Daytime counts AM free as free and PM free as half; Evening the other way round', () => {
    expect(valueOf('a', 'day')).toBe(1);
    expect(valueOf('e', 'day')).toBe(0.5);
    expect(valueOf('a', 'evening')).toBe(0);
    expect(valueOf('e', 'evening')).toBe(1);
    expect(valueOf('a', 'any')).toBe(0.5);
    const av = { a: { days: { [SAT]: 'a' } } };
    expect(scoreDay(members, av, SAT, { when: 'day' }).everyoneFree).toBe(true);
    expect(scoreRange(members, av, [SAT], { ...DEFAULT_FILTERS, when: 'day' }, '2027-01-01').byDay[SAT].everyoneFree).toBe(true);
  });
  it('old saved filters still work: Weekends only becomes Saturdays and Sundays, Evening becomes when: evening', () => {
    const f = normalizeFilters({ weekends: true, evening: true, from: '', to: '', mustHave: ['x'] });
    expect(f.days).toEqual([6, 0]);
    expect(f.when).toBe('evening');
    expect(activeFilterCount(f)).toBe(3);
    expect(activeFilterCount(normalizeFilters(null))).toBe(0);
    expect(normalizeFilters({ days: [6, 9, 'x'] }).days).toEqual([6]);
  });
  it('filtering to chosen weekdays', () => {
    const f = { ...DEFAULT_FILTERS, days: [5, 6] };
    expect(passesFilters(SAT, scoreDay(members, {}, SAT), f)).toBe(true);
    expect(passesFilters(TUE, scoreDay(members, {}, TUE), f)).toBe(false);
    expect(passesFilters('2027-01-10', scoreDay(members, {}, '2027-01-10'), f)).toBe(false); // Sunday
    expect(daysFilterName([6])).toBe('Saturdays');
    expect(daysFilterName([5, 6])).toBe('Fridays and Saturdays');
    expect(daysFilterName([0, 6])).toBe('Weekends');
    expect(daysFilterName([1, 3, 5])).toBe('Mon, Wed and Fri');
  });
  it('best months: with nothing marked, the long months don\'t win just for being long', () => {
    const months = rollingMonths('2026-12-01', 12);
    const { byDay } = scoreRange(ppl('a', 'b'), { a: { days: {} }, b: { days: {} } }, months.flatMap((m) => m.days), DEFAULT_FILTERS, '2026-12-01');
    const keys = bestMonths(months, byDay, { from: '2026-12-01', limit: 5 }).map((r) => r.key);
    expect(keys).not.toEqual(['2027-01', '2027-03', '2027-05', '2027-07', '2027-08']);
    expect(keys[0]).toBe('2026-12'); // all equal, so the soonest
    expect(bestMonths(months, byDay, { from: '2026-12-01' })[0].answered).toBe(0);
  });
  it('"based on": who has answered for the days shown, not just anyone with any dates', () => {
    // Two people mark free days in December only, one marks busy days, one has nothing.
    const av = {
      y: { mode: 'free', days: { '2026-12-04': 'f' } }, z: { mode: 'free', days: { '2026-12-05': 'f' } },
      b: { days: { '2026-12-10': 'b' } }, n: { days: {} },
    };
    const r = scoreRange(ppl('y', 'z', 'b', 'n'), av, days, DEFAULT_FILTERS, '2026-11-30');
    expect(r.counted).toBe(3);
    expect(r.answeredIn).toBe(3);
    const march = ['2027-03-12', '2027-03-13'].map((d) => r.byDay[d]);
    expect(answeredForAll(march)).toBe(1); // only the busy-day marker has answered for March
    expect(unansweredIds(march).sort()).toEqual(['n', 'y', 'z']);
    const months = rollingMonths('2026-11-30', 13);
    const mar = bestMonths(months, r.byDay, { from: '2026-11-30' }).find((m) => m.key === '2027-03');
    expect(mar.answered).toBe(1);
    expect(mar.count).toBe(4);
  });
});
