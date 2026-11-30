import { describe, it, expect } from 'vitest';
import {
  statusOn, valueOf, levelOf, applyBrush, setMarkingMode, setCycle, weeklyOn, setRepeat, autoFromParties, isAutoDay, sameMap, scoreDay, scoreRange, topDates, bestMonths, dayLabel, peopleLine, passesFilters, cleanAvailability, hasAnyDates, DEFAULT_FILTERS,
} from '../../src/lib/scoring.js';
import { rollingMonths } from '../../src/lib/dates.js';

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
  it('ranks months by great days', () => {
    const ranked = bestMonths(months, byDay);
    expect(ranked[0].key).toBe('2027-03'); // 31 perfect days
    expect(ranked[1].key).toBe('2027-02');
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
  it('the Busy brush on a blank day does nothing in free mode, Maybe and Evening still mark', () => {
    let av = setMarkingMode({ days: {}, repeat: {}, auto: {} }, 'free');
    av = applyBrush(av, FRI, 'b', { toggle: true });
    expect(av.days[FRI]).toBeUndefined();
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
    expect(top[0].ymd).toBe('2026-12-26'); // the first Fri or Sat a week away that everyone can do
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
    expect(peopleLine(s)).toBe('All 2 can make it (1 hasn\'t added dates)');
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

