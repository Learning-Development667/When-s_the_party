// Beta rounds 4 and 5, scoring: how far ahead someone has answered ("free on the other days up
// to March"), party days only in the months people answered themselves, the party's time,
// honest headings, family days, a Can't in the party's own group, names and small wording.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  answeredOn, answeredUpTo, applyBrush, autoFromParties, busyHorizon, cleanAvailability, dayLabel, defaultPartyTime, familyDayNote,
  filtersOnText, halfDayRule, hasAnyDates, markSource, monthPlus, onlyDaysText, peopleLine, quietFamilyDay, scoreDay, setMarkingMode,
  setRepeat, setThru, shortLine, someoneSure, statusOn, thruOffer, whenOfTime, withOwnParties, withoutDates,
} from '../../src/lib/scoring.js';
import { applyDiff, availDiff, changeWrite, staleChanges } from '../../src/lib/availDiff.js';
import { foldedDays, groupChanges, groupCopy, partyLayerChanges } from '../../src/lib/partyFold.js';
import { healChanges } from '../../src/lib/twoDevices.js';
import { addedDatesLine, basedOnLine } from '../../src/lib/countWords.js';
import { remindMessage, remindWho, shortNames } from '../../src/lib/remindText.js';
import { partyRemindText } from '../../src/lib/partyLinks.js';
import { mustHaveLabel } from '../../src/lib/a11yText.js';
import { ukTodayYmd } from '../../src/lib/dates.js';

const TODAY = '2026-12-01';
const ppl = (...ids) => ids.map((uid) => ({ uid }));

describe('how far ahead someone marking busy days has checked (thru)', () => {
  it('is kept when it is a month still to come, and dropped when it is over or not a month', () => {
    expect(cleanAvailability({ thru: '2027-03' }, TODAY).thru).toBe('2027-03');
    expect(cleanAvailability({ thru: '2026-12' }, TODAY).thru).toBe('2026-12');
    expect(cleanAvailability({ thru: '2026-10' }, TODAY)).not.toHaveProperty('thru');
    for (const bad of ['2027-13', '2027-3', 'March', 202703, '2027-03-31']) expect(cleanAvailability({ thru: bad }, TODAY)).not.toHaveProperty('thru');
  });
  it('answers every day up to the end of that month, or the last month marked if later', () => {
    const rob = { days: {}, repeat: {}, thru: '2027-02' };
    expect(busyHorizon(rob)).toBe('2027-02');
    expect(answeredOn(rob, '2027-02-28')).toBe(true);
    expect(answeredOn(rob, '2027-03-01')).toBe(false);
    expect(busyHorizon({ days: { '2027-05-01': 'b' }, thru: '2027-02' })).toBe('2027-05');
    expect(busyHorizon({ days: { '2026-12-12': 'b' }, thru: '2027-02' })).toBe('2027-02');
  });
  it('the reluctant tester: free whenever, says so once, and the group stops chasing', () => {
    const members = ppl('rob', 'org');
    const org = { days: { '2027-01-09': 'f', '2027-03-30': 'b' }, repeat: {} };
    const before = { rob: { days: {}, repeat: {} }, org };
    expect(withoutDates(members, before, TODAY).map((m) => m.uid)).toEqual(['rob']);
    const after = { rob: cleanAvailability(setThru({ days: {}, repeat: {} }, '2027-03'), TODAY), org };
    expect(withoutDates(members, after, TODAY)).toEqual([]);
    const s = scoreDay(members, after, '2027-01-09');
    expect(s.unanswered).toBe(0);
    expect(peopleLine(s)).toBe('Both can make it');
    expect(scoreDay(members, after, '2027-04-03').free.find((e) => e.uid === 'rob').noDates).toBe(true);
  });
  it('two busy days in December, nothing in January: January is not filled in, in My dates too (beta round 5)', () => {
    const av = { days: { '2026-12-12': 'b', '2026-12-19': 'b' }, repeat: {} };
    expect(answeredOn(av, '2027-01-09')).toBe(false);
    expect(markSource(av, '2027-01-09')).toBe('unset');
    expect(markSource(av, '2026-12-13')).toBe('blank');
    expect(statusOn(av, '2027-01-09', { own: true })).toBe('f'); // still counts as free
    const checked = setThru(av, '2027-01');
    expect(markSource(checked, '2027-01-09')).toBe('blank');
    expect(answeredOn(checked, '2027-01-09')).toBe(true);
  });
  it('only counts while marking busy days (a Free mark fills in a month when marking free days)', () => {
    const free = { mode: 'free', days: {}, repeat: {}, thru: '2027-03' };
    expect(answeredOn(free, '2027-01-09')).toBe(false);
    expect(answeredUpTo(free)).toBeNull();
    expect(hasAnyDates(free, TODAY)).toBe(false);
    expect(withoutDates(ppl('x'), { x: free }, TODAY)).toHaveLength(1);
    // Switching keeps it, so switching back puts it back.
    const switched = setMarkingMode(free, 'busy');
    expect(switched.thru).toBe('2027-03');
    expect(setMarkingMode(switched, 'free').thru).toBe('2027-03');
  });
  it('counts as having added dates, until its month is over', () => {
    expect(hasAnyDates({ days: {}, thru: '2027-01' }, TODAY)).toBe(true);
    expect(hasAnyDates({ days: {}, thru: '2026-11' }, TODAY)).toBe(false);
    expect(withoutDates(ppl('x'), { x: { thru: '2026-12' } }, '2026-12-31')).toHaveLength(0);
    expect(withoutDates(ppl('x'), { x: { thru: '2026-12' } }, '2027-01-01')).toHaveLength(1);
  });
  it('is never lost by marking a day or setting a pattern', () => {
    const av = cleanAvailability({ days: {}, repeat: {}, thru: '2027-03' }, TODAY);
    for (const next of [applyBrush(av, '2027-01-09', 'b'), applyBrush(av, '2027-01-09', 'clear'), setRepeat(av, 2, 'm')]) {
      expect(availDiff(av, cleanAvailability(next, TODAY))).not.toHaveProperty('thru');
    }
  });
  it('is saved as one field, taken away with null, and tidied once it is over', () => {
    expect(availDiff({ days: {} }, { days: {}, thru: '2027-02' })).toEqual({ thru: '2027-02' });
    expect(availDiff({ days: {}, thru: '2027-02' }, { days: {} })).toEqual({ thru: null });
    expect(applyDiff({ days: {} }, { thru: '2027-02' }).thru).toBe('2027-02');
    expect(changeWrite({ thru: '2027-02' }, 'DEL').fields).toEqual(['thru']);
    expect(staleChanges({ thru: '2026-10' }, TODAY)).toEqual({ thru: null });
    expect(staleChanges({ thru: '2026-12' }, TODAY)).toEqual({});
    expect(setThru({ days: {}, thru: '2027-02' }, null)).not.toHaveProperty('thru');
  });
  it('reaches every group copy, and a copy that missed it is put right', () => {
    const master = cleanAvailability({ days: { '2026-12-12': 'b' }, repeat: {}, thru: '2027-02' }, TODAY);
    expect(groupCopy(master).thru).toBe('2027-02');
    expect(healChanges(master, { days: { '2026-12-12': 'b' }, repeat: {} }, TODAY)).toEqual({ thru: '2027-02' });
  });
  it('Done offers it when the next three months are not all answered', () => {
    expect(monthPlus('2026-12', 2)).toBe('2027-02');
    expect(monthPlus('2026-11', 14)).toBe('2028-01');
    expect(thruOffer({ days: {} }, '2026-12')).toBe('2027-02');
    expect(thruOffer(undefined, '2026-12')).toBe('2027-02');
    expect(thruOffer({ days: { '2026-12-12': 'b' } }, '2026-12')).toBe('2027-02');
    expect(thruOffer({ days: { '2027-02-12': 'b' } }, '2026-12')).toBeNull();
    expect(thruOffer({ days: {}, thru: '2027-04' }, '2026-12')).toBeNull();
    expect(thruOffer({ days: {}, repeat: { 2: 'b' } }, '2026-12')).toBeNull();
    expect(thruOffer({ mode: 'free', days: {} }, '2026-12')).toBeNull();
  });
});

describe('beta round 4: a Free tap while marking busy days changes nothing (so the screen says why)', () => {
  it('leaves no change behind, in a month answered or not', () => {
    const av = cleanAvailability({ days: { '2026-12-12': 'b' }, repeat: {} }, TODAY);
    for (const day of ['2026-12-19', '2027-01-09']) expect(availDiff(av, cleanAvailability(applyBrush(av, day, 'clear', { toggle: true }), TODAY))).toEqual({});
  });
});

describe('party days only count where people answered themselves (beta rounds 4 and 5)', () => {
  const D = '2026-12-12';
  it('two friends who never added dates stay "hasn\'t added dates" after one goes to a party', () => {
    const members = ppl('alex', 'bea');
    const alex = groupCopy({ days: {}, repeat: {}, auto: { [D]: 'b' } });
    const bea = groupCopy({ days: {}, repeat: {}, auto: {} });
    const av = { alex, bea };
    expect(withoutDates(members, av, TODAY).map((m) => m.uid)).toEqual(['alex', 'bea']);
    const s = scoreDay(members, av, '2026-12-19');
    expect(s.level).not.toBe('best');
    expect(peopleLine(s)).not.toMatch(/can make it/);
  });
  it('the phone and the scheduled job write the same days', () => {
    const cases = [
      { days: {}, repeat: {} },
      { days: { '2026-12-05': 'm' }, repeat: {} },
      { days: {}, repeat: {}, thru: '2026-12' },
      { mode: 'free', days: { '2026-12-05': 'f' }, repeat: {} },
      { mode: 'free', days: {}, repeat: {} },
    ];
    const auto = { [D]: 'b', '2027-01-16': 'm' };
    for (const master of cases) {
      const job = applyDiff(groupCopy(master), partyLayerChanges(master, auto));
      delete job.auto;
      const phone = groupCopy({ ...master, auto });
      expect(job.days).toEqual(phone.days);
      expect(foldedDays({ ...master, auto })).toEqual(phone.days);
    }
  });
  it('a later mark brings an earlier party day in, and taking it away takes it out', () => {
    const master = cleanAvailability({ days: {}, repeat: {}, auto: { [D]: 'b' } }, TODAY);
    expect(groupChanges(master, { 'days.2027-01-09': 'b' })[`days.${D}`]).toBe('b');
    const marked = applyDiff(master, { 'days.2027-01-09': 'b' });
    expect(groupChanges(marked, { 'days.2027-01-09': null })[`days.${D}`]).toBeNull();
  });
});

describe('beta round 4: parties are UK dates for a phone abroad too', () => {
  it('a Sydney phone already on 2 December keeps the UK party on 1 December', () => {
    const now = new Date('2026-12-01T14:00:00Z'); // 1am on 2 December in Sydney, 2pm in London
    expect(ukTodayYmd(now)).toBe('2026-12-01');
    const parties = [{ status: 'confirmed', date: '2026-12-01', votes: { me: 'going' } }];
    expect(autoFromParties(parties, 'me', ukTodayYmd(now))).toEqual({ '2026-12-01': 'b' });
    expect(autoFromParties(parties, 'me', '2026-12-02')).toEqual({}); // what the phone's own date did
    expect(cleanAvailability({ auto: { '2026-12-01': 'b' } }, ukTodayYmd(now)).auto).toEqual({ '2026-12-01': 'b' });
  });
  it('the app works party days out with the UK date, like the job', () => {
    const src = readFileSync(new URL('../../src/store/calendarOps.js', import.meta.url), 'utf8');
    expect(src).toMatch(/autoFromParties\([^;]*uid\(\), ukTodayYmd\(\)\)/);
    expect(src).toMatch(/cleanAvailability\(\{ auto: want \}, ukTodayYmd\(\)\)/);
  });
});

describe("beta round 4: the party's time decides how half days count", () => {
  it('evening from 5pm, daytime before 1pm, otherwise either', () => {
    expect(whenOfTime('19:00')).toBe('evening');
    expect(whenOfTime('17:00')).toBe('evening');
    expect(whenOfTime('12:30')).toBe('day');
    expect(whenOfTime('09:00')).toBe('day');
    expect(whenOfTime('14:00')).toBe('any');
    expect(whenOfTime('')).toBe('any');
    expect(whenOfTime(undefined)).toBe('any');
  });
  it('a 7pm curry: someone PM free is free, not half there', () => {
    const members = ppl('a', 'b', 'c', 'd', 'pm');
    const av = { a: { days: { '2027-01-15': 'f' } }, b: { days: { '2027-01-15': 'f' } }, c: { days: { '2027-01-15': 'f' } }, d: { days: { '2027-01-15': 'f' } }, pm: { days: { '2027-01-15': 'e' } } };
    const party = { status: 'proposed', date: '2027-01-15', time: '19:00', votes: {} };
    const s = scoreDay(members, withOwnParties(av, [party]), party.date, { when: whenOfTime(party.time) });
    expect(peopleLine(s)).toBe('All 5 can make it');
    // A lunch: someone busy from the afternoon (AM free) is free, PM free is half.
    const lunch = scoreDay(members, av, '2027-01-15', { when: whenOfTime('12:30') });
    expect(peopleLine(lunch)).toBe('4 of 5 free, 1 PM free');
  });
  it('the Suggest form starts at lunchtime when looking for daytime dates', () => {
    expect(defaultPartyTime('day')).toBe('12:30');
    expect(whenOfTime(defaultPartyTime('day'))).toBe('day');
    expect(defaultPartyTime('evening')).toBe('19:00');
    expect(defaultPartyTime('any')).toBe('19:00');
  });
  it('says how half days were counted', () => {
    expect(halfDayRule('evening')).toMatch(/PM free counts as free/);
    expect(halfDayRule('day')).toMatch(/AM free counts as free/);
    expect(halfDayRule('any')).toBe('');
  });
});

describe('beta round 5: the family day notice never contradicts the marks', () => {
  const BOX = '2026-12-26';
  const at = (marks) => scoreDay(ppl(...marks.map((_, i) => `p${i}`)), Object.fromEntries(marks.map((v, i) => [`p${i}`, { days: v ? { [BOX]: v } : { '2026-12-30': 'b' } }])), BOX);
  it('"Nobody has marked" only when nobody has marked it busy or maybe', () => {
    const quiet = at([null, null, null, null, null]);
    expect(quietFamilyDay(quiet)).toBe(true);
    expect(familyDayNote(quiet, 'Boxing Day')).toMatch(/^Nobody has marked Boxing Day busy/);
    const one = at([null, null, null, null, 'b']);
    expect(quietFamilyDay(one)).toBe(true);
    expect(familyDayNote(one, 'Boxing Day')).not.toMatch(/Nobody/);
    expect(familyDayNote(one, 'Boxing Day')).toBe('Most people have family plans on Boxing Day, even if they haven\'t marked it. Check with everyone before suggesting it.');
    expect(familyDayNote(at([null, null, 'm']))).not.toMatch(/Nobody/);
    expect(familyDayNote(quiet)).toMatch(/^Nobody has marked it busy/);
  });
});

describe('beta round 5: a Can\'t on this group\'s party counts as busy everywhere in the group', () => {
  it('the Dates tab agrees with the party page', () => {
    const members = ppl('finn', 'x');
    const av = { finn: { days: { '2027-01-30': 'b' } }, x: { days: { '2027-01-30': 'b' } } };
    const party = { status: 'proposed', date: '2027-01-16', votes: { finn: 'cant' } };
    const tab = scoreDay(members, withOwnParties(av, [party]), party.date);
    const page = scoreDay(members, withOwnParties(av, [party], { cantIsBusy: true }), party.date);
    expect(tab.busy.map((e) => e.uid)).toEqual(['finn']);
    expect(peopleLine(tab)).toBe(peopleLine(page));
  });
});

describe('beta round 5: headings describe the people, not just the colour', () => {
  const D = '2027-01-16';
  const day = (marks) => scoreDay(ppl(...marks.map((_, i) => `p${i}`)), Object.fromEntries(marks.map((v, i) => [`p${i}`, v === null ? undefined : v === 'f' ? { days: { '2027-01-30': 'b' } } : { days: { [D]: v } }])), D);
  const n = (v, k) => Array(k).fill(v);
  it("the tester's days", () => {
    expect(dayLabel(day([...n('f', 3), ...n('m', 15)]))).toBe('Lots of maybes');
    expect(dayLabel(day([...n('f', 4), ...n('m', 13), 'b']))).toBe('Lots of maybes');
    expect(dayLabel(day([...n('f', 5), ...n('m', 11), 'b', 'b']))).toBe('Lots of maybes');
    expect(dayLabel(day(['f', 'm', 'm', 'b']))).toBe('Lots of maybes');
    expect(dayLabel(day(['m', 'm', 'm']))).toBe('Nobody sure yet');
  });
  it('"Many can\'t make it" needs at least a quarter busy', () => {
    expect(dayLabel(day(['f', 'f', 'a', 'a', 'a', 'a', 'a', 'b']))).toBe('Some can\'t make it');
    expect(dayLabel(day(['f', 'a', 'a', 'b']))).toBe('Many can\'t make it');
  });
  it('never names a group whose count contradicts it (every mix of up to 5 people)', () => {
    const opts = [null, 'b', 'm', 'a', 'e', 'f'];
    const check = (marks) => {
      const s = day(marks);
      const label = dayLabel(s);
      const busy = s.busy.length; const maybes = s.maybe.filter((e) => e.status === 'm').length;
      const sure = s.free.length - s.unanswered;
      if (label === 'Many can\'t make it') expect(busy * 4).toBeGreaterThanOrEqual(s.count);
      if (label === 'Most can\'t make it') expect(busy * 2).toBeGreaterThan(s.count);
      if (/can't make it/.test(label)) expect(busy).toBeGreaterThan(0);
      if (label === 'Half can make it') expect(sure * 2).toBe(s.count);
      if (label === 'Half can\'t make it') expect(busy * 2).toBe(s.count);
      if (label === 'Nobody sure yet') expect(sure).toBe(0);
      if (/maybes/.test(label)) { expect(maybes).toBeGreaterThan(0); expect(maybes).toBeGreaterThanOrEqual(busy); }
      if (/^Nobody busy/.test(label)) expect(busy).toBe(0);
    };
    const walk = (k, marks) => { if (marks.length === k) { check(marks); return; } for (const o of opts) walk(k, [...marks, o]); };
    for (let k = 2; k <= 5; k++) walk(k, []);
  });
});

describe('beta round 5: two people with the same first name', () => {
  it('keep their full names in reminders and the must-have chip', () => {
    expect(shortNames(['Sam Patel', 'Sam Okafor', 'Mia Jones'])).toEqual(['Sam Patel', 'Sam Okafor', 'Mia']);
    expect(remindWho(['Sam Patel', 'Sam Okafor'])).toBe('Sam Patel and Sam Okafor');
    expect(remindMessage({ names: ['Sam Patel', 'Sam Okafor'], url: 'u' })).toMatch(/^Sam Patel and Sam Okafor, can you add/);
    const party = { title: 'Curry', date: '2027-01-15', status: 'proposed' };
    expect(partyRemindText(party, 'u', { names: ['Sam Patel', 'Sam Okafor'] })).toMatch(/^Sam Patel and Sam Okafor, can you make Curry/);
    expect(partyRemindText(party, 'u', { names: ['Sam Patel', 'Mia Jones'] })).toMatch(/^Sam and Mia, can you make/);
    expect(mustHaveLabel(['Sam Patel', 'Sam Okafor'])).toBe('Must have: Sam Patel and Sam Okafor');
  });
});

describe('beta round 5: small wording', () => {
  it('a group of two is "both"', () => {
    const both = scoreDay(ppl('a', 'b'), { a: { days: { '2027-01-16': 'f' } }, b: { days: { '2027-01-16': 'f' } } }, '2027-01-16');
    expect(peopleLine(both)).toBe('Both can make it');
    expect(shortLine(both)).toBe('both');
    expect(addedDatesLine(2, 2)).toBe('Both have added dates');
    expect(basedOnLine([both], 2)).toBe('Based on both of you');
    expect(addedDatesLine(3, 3)).toBe('All 3 have added dates');
  });
  it('"Only weekends", but "Only Saturdays"; "1 filter on"', () => {
    expect(onlyDaysText([6, 0])).toBe('Only weekends');
    expect(onlyDaysText([1, 2, 3, 4, 5])).toBe('Only weekdays');
    expect(onlyDaysText([6])).toBe('Only Saturdays');
    expect(onlyDaysText([1, 3, 5])).toBe('Only Mon, Wed and Fri');
    expect(filtersOnText(1)).toBe('1 filter on');
    expect(filtersOnText(2)).toBe('2 filters on');
  });
  it('"Also good" and "Other good dates" leave out days nobody has said they\'re free on', () => {
    const members = ppl('a', 'b', 'c', 'd');
    expect(someoneSure(scoreDay(members, {}, '2027-03-06'))).toBe(false);
    expect(someoneSure(scoreDay(members, { a: { days: { '2027-03-30': 'b' } } }, '2027-03-06'))).toBe(true);
  });
  it('no em dashes in the new words', () => {
    const words = [halfDayRule('evening'), halfDayRule('day'), familyDayNote(null, 'Boxing Day'), onlyDaysText([6, 0]), shortNames(['A B']).join()];
    for (const w of words) expect(w).not.toMatch(/—/);
  });
});
