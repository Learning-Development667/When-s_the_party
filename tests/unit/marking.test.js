// Beta round 2: scoring and the two ways of marking (busy days or free days).
import { describe, it, expect } from 'vitest';
import {
  applyBrush, answeredOn, bestMonths, cleanAvailability, dayLabel, freeCoverage, markSource, rotaLines, scoreDay, setCycle,
  setMarkingMode, setRepeat, statusOn, LEVEL_LABEL,
} from '../../src/lib/scoring.js';
import { addDays, rangeOf, rollingMonths } from '../../src/lib/dates.js';

const LEVEL_RANK = { best: 4, open: 3, good: 2, ok: 1, low: 0 };
const EMPTY = { days: {}, repeat: {}, auto: {} };

describe('a day never looks better after someone answers Busy (item 5)', () => {
  const DAY = '2027-03-13';
  // Each person: f free, m maybe, e PM free, b busy, u hasn't answered for March.
  const person = (k) => (k === 'u' ? { days: { '2026-12-20': 'b' } } : { days: { [DAY]: k, '2027-03-31': 'b' } });
  const score = (mix) => scoreDay(mix.map((_, i) => ({ uid: `p${i}` })), Object.fromEntries(mix.map((k, i) => [`p${i}`, person(k)])), DAY);
  const mixes = (n) => {
    if (!n) return [[]];
    return mixes(n - 1).flatMap((m) => ['f', 'm', 'e', 'b', 'u'].map((k) => [...m, k]));
  };
  it('the parent\'s March: 0 of 4 free, 1 busy, 3 not answered is not green and not "free"', () => {
    const before = score(['u', 'u', 'u', 'u']);
    const after = score(['b', 'u', 'u', 'u']);
    expect(before.level).toBe('open');
    expect(after.level).toBe('ok');
    expect(dayLabel(after)).toBe('Some can\'t make it');
    expect(dayLabel(after)).not.toMatch(/free/i);
    expect(LEVEL_RANK[after.level]).toBeLessThan(LEVEL_RANK[before.level]);
  });
  it('for every mix of up to 5 people, answering Busy (or Maybe) never raises the day', () => {
    let checked = 0;
    for (let n = 1; n <= 5; n++) {
      for (const mix of mixes(n)) {
        const s = score(mix);
        // Nobody sure is never green, starred or called free.
        const sure = s.free.length - s.unanswered;
        if (s.unanswered && sure * 2 < s.count) expect(['best', 'good']).not.toContain(s.level);
        if (sure === 0 && s.count > 1) expect(dayLabel(s)).not.toMatch(/free(?! for part)/i);
        mix.forEach((k, i) => {
          if (k !== 'u') return;
          for (const answer of ['b', 'm']) {
            const t = score(mix.map((x, j) => (j === i ? answer : x)));
            expect(LEVEL_RANK[t.level]).toBeLessThanOrEqual(LEVEL_RANK[s.level]);
            expect(t.pct).toBeLessThanOrEqual(s.pct);
            checked += 1;
          }
        });
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });
  it('green still needs only one person short once at least half have said they\'re free', () => {
    const s = score(['f', 'f', 'b', 'u']);
    expect(s.level).toBe('good');
    expect(dayLabel(s)).toBe('Nearly everyone free so far');
    expect(LEVEL_LABEL[score(['f', 'f', 'f', 'b']).level]).toBe('Nearly everyone free');
  });
});

describe('only a Free mark fills in a month for a free-days marker (item 8)', () => {
  const start = () => setMarkingMode(applyBrush(setMarkingMode(EMPTY, 'free'), '2026-12-05', 'clear'), 'free');
  it('a Maybe on Mothering Sunday stays a mark of its own: the rest of March isn\'t busy', () => {
    const av = applyBrush(start(), '2027-03-07', 'm');
    expect(av.days['2027-03-07']).toBe('m');
    expect([...freeCoverage(av)]).toEqual(['2026-12']);
    expect(statusOn(av, '2027-03-07')).toBe('m');
    expect(statusOn(av, '2027-03-13')).toBe('f'); // not answered: counts as free, flagged
    expect(markSource(av, '2027-03-13')).toBe('unset');
    expect(answeredOn(av, '2027-03-07')).toBe(true);
    expect(answeredOn(av, '2027-03-13')).toBe(false);
    // Tapping Maybe again takes it off.
    expect(applyBrush(av, '2027-03-07', 'm', { toggle: true }).days['2027-03-07']).toBeUndefined();
  });
  it('part days and busy days don\'t fill in a month either; a Free mark does', () => {
    let av = applyBrush(start(), '2027-03-06', 'e');
    av = applyBrush(av, '2027-03-08', 'a');
    av = applyBrush(av, '2027-03-09', 'b');
    expect([...freeCoverage(av)]).toEqual(['2026-12']);
    av = applyBrush(av, '2027-03-20', 'clear');
    expect([...freeCoverage(av)].sort()).toEqual(['2026-12', '2027-03']);
    expect(statusOn(av, '2027-03-13')).toBe('b');
    expect(statusOn(av, '2027-03-06')).toBe('e');
  });
  it('only a weekly Free pattern fills in every month; Maybe, part day and busy patterns don\'t', () => {
    for (const st of ['m', 'e', 'a', 'b']) expect(freeCoverage(setRepeat(start(), 2, st))).not.toBe('all');
    expect(freeCoverage(setRepeat(start(), 6, 'f'))).toBe('all');
    expect(freeCoverage(setCycle(start(), 6, { s: 'e', on: 2, off: 1, from: '2026-12-05' }))).not.toBe('all');
    expect(freeCoverage(setCycle(start(), 6, { s: 'f', on: 2, off: 1, from: '2026-12-05' }))).toBe('all');
  });
});

describe('switching marking way keeps what every day means (items 6 and 7)', () => {
  const days = rangeOf('2026-12-01', '2027-12-31');
  // What my groups see, whether it counts as answered, and what I see in My dates, for every day.
  const picture = (av) => days.map((d) => `${statusOn(av, d)}${answeredOn(av, d) ? '' : '?'}${statusOn(av, d, { own: true })}`).join(' ');
  const groupPicture = (av) => days.map((d) => statusOn(av, d)).join('');
  const roundTrip = (av, first) => {
    const other = first === 'free' ? 'busy' : 'free';
    const there = setMarkingMode(av, first);
    const back = setMarkingMode(there, other);
    return { there, back };
  };
  const ROTAS = [
    ['busy 3 weeks in 4', { s: 'b', on: 3, off: 1 }],
    ['Maybe 1 week in 2', { s: 'm', on: 1, off: 1 }],
    ['PM free 3 weeks in 4', { s: 'e', on: 3, off: 1 }],
    ['AM free 2 weeks in 3', { s: 'a', on: 2, off: 1 }],
    ['busy every week', { s: 'b', on: 1, off: 0 }],
  ];
  for (const [name, rota] of ROTAS) {
    for (const until of [null, '2027-04-26']) {
      it(`busy days, ${name}${until ? ' with an end date' : ''}: to free days and back is exactly as it was`, () => {
        let av = { ...EMPTY };
        for (const dow of [1, 2, 3, 4, 5]) av = setCycle(av, dow, { ...rota, from: addDays('2026-11-30', dow - 1), until: until && addDays(until, dow - 1) });
        av = applyBrush(av, '2026-12-19', 'b');
        av = cleanAvailability(av, '2026-12-01');
        const before = picture(av);
        const { there, back } = roundTrip(av, 'free');
        expect(back).toEqual(av);
        expect(picture(back)).toBe(before);
        // While marking free days: the pattern's own days say the same to the group ...
        for (const d of days) {
          const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
          const inside = dow >= 1 && dow <= 5 && d >= '2026-11-30' && !(until && d > addDays(until, 4));
          if (inside) expect(statusOn(there, d)).toBe(statusOn(av, d));
        }
        // ... the carried pattern fills in nothing, so the weekend shows "hasn't added dates" (item 6) ...
        expect(markSource(there, '2026-12-12')).toBe('unset');
        expect(statusOn(there, '2027-06-19')).toBe('f');
        expect(freeCoverage(there) === 'all').toBe(false);
        // ... and no day became busier for the group.
        for (const d of days) expect(['b', 'm', 'e', 'a', 'f'].indexOf(statusOn(there, d)) >= ['b', 'm', 'e', 'a', 'f'].indexOf(statusOn(av, d)) || statusOn(there, d) === statusOn(av, d)).toBe(true);
      });
      it(`free days, ${name.replace('busy', 'free')}${until ? ' with an end date' : ''}: to busy days and back is exactly as it was`, () => {
        let av = setMarkingMode(EMPTY, 'free');
        const s = rota.s === 'b' ? 'f' : rota.s;
        for (const dow of [5, 6]) av = setCycle(av, dow, { ...rota, s, from: addDays('2026-12-04', dow - 5), until: until && addDays(until, dow - 1) });
        av = applyBrush(av, '2027-01-13', 'clear');
        av = applyBrush(av, '2027-02-10', 'm');
        av = cleanAvailability(av, '2026-12-01');
        const before = picture(av);
        const { there, back } = roundTrip(av, 'busy');
        expect(back).toEqual(av);
        expect(picture(back)).toBe(before);
        // While marking busy days the pattern's days say what they said in My dates before
        // (its off weeks stay busy), so the rota is recognisably the same.
        for (const d of rangeOf('2026-12-04', until || '2027-12-31')) {
          const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
          if (dow === 5 && !(av.days && av.days[d])) expect(statusOn(there, d)).toBe(statusOn(av, d, { own: true }));
        }
      });
    }
  }
  it('the nurse: busy 3 on, 1 off every day, to free days and back keeps her rota (item 7c)', () => {
    let av = { ...EMPTY };
    for (const dow of [0, 1, 2, 3, 4, 5, 6]) av = setCycle(av, dow, { s: 'b', on: 3, off: 1, from: addDays('2026-11-30', (dow + 6) % 7) });
    const { there, back } = roundTrip(av, 'free');
    expect(statusOn(av, '2026-12-09')).toBe('b');
    expect(statusOn(there, '2026-12-09')).toBe('b');
    expect(statusOn(back, '2026-12-09')).toBe('b');
    expect(groupPicture(there)).toBe(groupPicture(av));
    expect(back).toEqual(cleanAvailability(av, '1970-01-02'));
  });
  it('a PM free rota keeps its free week when switching to free days (item 7a)', () => {
    const av = setCycle(EMPTY, 1, { s: 'e', on: 3, off: 1, from: '2026-11-30' });
    const free = setMarkingMode(av, 'free');
    expect(statusOn(av, '2026-12-21')).toBe('f');
    expect(statusOn(free, '2026-12-21')).toBe('f');
    expect(statusOn(free, '2026-12-21', { own: true })).toBe('f');
  });
  it('a free-days PM free rota keeps its busy week when switching to busy days (item 7b)', () => {
    const av = setCycle(setMarkingMode({ days: { '2026-12-05': 'f' } }, 'free'), 1, { s: 'e', on: 3, off: 1, from: '2026-11-30' });
    expect(statusOn(av, '2026-12-21')).toBe('b');
    expect(statusOn(setMarkingMode(av, 'busy'), '2026-12-21')).toBe('b');
  });
  it('Maybe every Tuesday: switching to free days leaves Saturdays as not added yet (item 6)', () => {
    const av = setRepeat(EMPTY, 2, 'm');
    const free = setMarkingMode(av, 'free');
    expect(statusOn(free, '2026-12-05')).toBe('f');
    expect(markSource(free, '2026-12-05')).toBe('unset');
    expect(statusOn(free, '2026-12-08')).toBe('m');
    expect(setMarkingMode(free, 'busy')).toEqual(cleanAvailability(av, '1970-01-02'));
  });
  it('free days with Free marks and a weekly Free day: to busy days and back loses nothing', () => {
    let av = setMarkingMode(EMPTY, 'free');
    av = applyBrush(av, '2026-12-04', 'clear');
    av = applyBrush(av, '2027-03-07', 'm');
    av = setRepeat(av, 6, 'f');
    const { there, back } = roundTrip(av, 'busy');
    expect(back).toEqual(cleanAvailability(av, '1970-01-02'));
    expect(picture(back)).toBe(picture(av));
    expect(there.days['2026-12-04']).toBe('f');
  });
  it('the switch dialog names each pattern as it will be', () => {
    let av = setCycle(EMPTY, 1, { s: 'b', on: 3, off: 1, from: '2026-11-30' });
    av = setCycle(av, 2, { s: 'e', on: 2, off: 2, from: '2026-12-01' });
    av = setRepeat(av, 3, 'm');
    expect(rotaLines(av)).toEqual(['Mondays: busy 3 weeks, then free 1 week', 'Tuesdays: PM free 2 weeks, then free 2 weeks']);
    expect(rotaLines(setMarkingMode(av, 'free'))).toEqual(['Mondays: busy 3 weeks, then free 1 week', 'Tuesdays: PM free 2 weeks, then free 2 weeks']);
    const freeWay = setCycle(setMarkingMode(EMPTY, 'free'), 5, { s: 'f', on: 1, off: 1, from: '2026-12-04' });
    expect(rotaLines(freeWay)).toEqual(['Fridays: free 1 week, then busy 1 week']);
    expect(rotaLines(setMarkingMode(freeWay, 'busy'))).toEqual(['Fridays: free 1 week, then busy 1 week']);
  });
  it('a carried pattern keeps its off weeks as its other parts change', () => {
    const free = setMarkingMode(setCycle(EMPTY, 1, { s: 'b', on: 3, off: 1, from: '2026-11-30' }), 'free');
    const longer = setCycle(free, 1, { ...free.cycle['1'], on: 4 });
    expect(longer.cycle['1']).toEqual({ s: 'b', on: 4, off: 1, from: '2026-11-30', o: 'f' });
    expect(statusOn(longer, '2026-12-28')).toBe('f');
  });
});

describe('best months: a month only part of the group has filled in never outranks one everyone has (item 20)', () => {
  const months = rollingMonths('2026-12-01', 4);
  const four = ['p', 'a', 'b', 'c'].map((uid) => ({ uid }));
  const rank = (av) => {
    const byDay = {};
    for (const m of months) for (const d of m.days) byDay[d] = { ...scoreDay(four, av, d), pass: true };
    return bestMonths(months, byDay, { from: '2026-12-01' });
  };
  it('the parent\'s group: December, filled in by all 4, comes before February, filled in by 2', () => {
    let pip = setMarkingMode(EMPTY, 'free');
    for (const d of rangeOf('2026-12-02', '2027-01-31')) if (!['2026-12-24', '2026-12-25', '2027-01-16'].includes(d)) pip = applyBrush(pip, d, 'clear');
    const av = { p: pip, a: { days: { '2027-02-26': 'b', '2026-12-24': 'b' } }, b: { days: { '2027-02-27': 'b' } }, c: { days: { '2027-01-30': 'b' } } };
    const ranked = rank(av);
    const dec = ranked.find((r) => r.key === '2026-12');
    const feb = ranked.find((r) => r.key === '2027-02');
    expect(dec.answered).toBe(4);
    expect(feb.answered).toBe(2);
    expect(ranked.indexOf(dec)).toBeLessThan(ranked.indexOf(feb));
    expect(ranked[0].answered).toBe(4);
  });
  it('a 4-of-4 month of mostly 3-of-4 days beats a 2-of-4 month that is wide open', () => {
    const busyDec = Object.fromEntries(rangeOf('2026-12-02', '2026-12-28').map((d) => [d, 'b']));
    const av = {
      p: { days: { ...busyDec, '2027-02-01': 'b' } }, a: { days: { '2027-02-01': 'b' } },
      b: { days: { '2026-12-31': 'm' } }, c: { days: { '2026-12-31': 'm' } },
    };
    const ranked = rank(av);
    expect(ranked[0].key).toBe('2026-12');
    expect(ranked[0].good).toBeGreaterThan(0);
  });
});

describe('a Maybe or part day rota made while marking free days (item 7, shifts s7)', () => {
  it('its weeks off are busy, as its sentence says, even in a month not filled in yet', () => {
    const av = setCycle(setMarkingMode(EMPTY, 'free'), 1, { s: 'e', on: 3, off: 1, from: '2026-11-30' });
    expect(av.cycle['1'].o).toBe('b');
    expect(statusOn(av, '2026-12-21')).toBe('b');
    expect(answeredOn(av, '2026-12-21')).toBe(true);
    expect(statusOn(av, '2026-12-22')).toBe('f'); // a blank Tuesday in December: not added yet
    expect(markSource(av, '2026-12-22')).toBe('unset');
    expect(statusOn(setMarkingMode(av, 'busy'), '2026-12-21')).toBe('b');
    expect(setMarkingMode(setMarkingMode(av, 'busy'), 'free')).toEqual(cleanAvailability(av, '1970-01-02'));
  });
  it('a Free rota\'s weeks off stay plain blank (it fills in its months, so they\'re busy anyway)', () => {
    const av = setCycle(setMarkingMode(EMPTY, 'free'), 5, { s: 'f', on: 1, off: 1, from: '2026-12-04' });
    expect(av.cycle['5'].o).toBeUndefined();
    expect(freeCoverage(av)).toBe('all');
    expect(freeCoverage(setMarkingMode(setMarkingMode(av, 'busy'), 'free'))).toBe('all');
  });
});

describe('the switch dialog\'s pattern names', () => {
  it('weekdays sharing a pattern are named together', () => {
    let av = { ...EMPTY };
    for (const dow of [0, 1, 2, 3, 4, 5, 6]) av = setCycle(av, dow, { s: 'b', on: 3, off: 1, from: addDays('2026-11-30', (dow + 6) % 7) });
    expect(rotaLines(av)).toEqual(['Every day: busy 3 weeks, then free 1 week']);
    av = setCycle(av, 6, null);
    av = setCycle(av, 0, { s: 'm', on: 1, off: 1, from: '2026-12-06' });
    expect(rotaLines(av)).toEqual(['Weekdays: busy 3 weeks, then free 1 week', 'Sundays: maybe 1 week, then free 1 week']);
  });
});
