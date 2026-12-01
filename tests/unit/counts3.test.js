// Beta round 3: the words and counts agree with the numbers on screen, reminders say who they
// chase, and a friend abroad sees the same best date and is told where things go by the UK.
import { describe, it, expect, afterEach } from 'vitest';
import { countParts, dayLabel, peopleLine, scoreDay, scoreRange, topDates, withoutDates, DEFAULT_FILTERS } from '../../src/lib/scoring.js';
import { namesList, remindMessage, remindMonth, remindWho } from '../../src/lib/remindText.js';
import { addedDatesLine, basedOnLine, hasHave, topTitle, waitingTitle } from '../../src/lib/countWords.js';
import { deadlineWords, rollingMonths, toYmd, ukRelativeDay, ukTodayYmd, yourTime } from '../../src/lib/dates.js';

const ppl = (...ids) => ids.map((uid) => ({ uid }));
const DAY = '2027-01-16';
// One person's dates: 'f' free (answered: a mark elsewhere in the month), 'b' busy, 'm' maybe,
// 'a'/'e' part days, null hasn't added any dates.
const avOf = (v) => (v === null ? undefined : v === 'f' ? { days: { '2027-01-30': 'b' } } : { days: { [DAY]: v } });
const day = (marks) => scoreDay(ppl(...marks.map((_, i) => `p${i}`)), Object.fromEntries(marks.map((v, i) => [`p${i}`, avOf(v)])), DAY);

describe('item 6: "Half can make it" only when half have said they are free', () => {
  it('1 of 4 free, 2 busy, 1 hasn\'t added dates is not "half can make it"', () => {
    const s = day(['f', 'b', 'b', null]);
    expect(peopleLine(s)).toBe('1 of 4 free, 2 busy, 1 hasn\'t added dates');
    expect(dayLabel(s)).not.toBe('Half can make it');
    expect(dayLabel(s)).toBe('Half can\'t make it');
  });
  it('0 of 2 free, 1 busy, 1 hasn\'t added dates is not "half can make it"', () => {
    const s = day(['b', null]);
    expect(peopleLine(s)).toBe('0 of 2 free, 1 busy, 1 hasn\'t added dates');
    expect(dayLabel(s)).not.toBe('Half can make it');
  });
  it('2 of 4 free and 2 busy still is', () => {
    expect(dayLabel(day(['f', 'f', 'b', 'b']))).toBe('Half can make it');
  });
  it('across every mix of 2 to 4 people, "half can make it" means exactly half said free', () => {
    const opts = [null, 'b', 'm', 'a', 'e', 'f'];
    const mixes = (n) => (n === 0 ? [[]] : mixes(n - 1).flatMap((m) => opts.map((o) => [...m, o])));
    let seen = 0;
    for (const n of [2, 3, 4]) {
      for (const marks of mixes(n)) {
        const s = day(marks);
        const label = dayLabel(s);
        if (label === 'Half can make it') { seen += 1; expect(countParts(s).sure * 2).toBe(s.count); }
        if (label === 'Half can\'t make it') expect(s.busy.length * 2).toBe(s.count);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('item 16: "for this day", and one count of who has added dates', () => {
  it('peopleLine can say the count is about this day', () => {
    const s = day(['f', 'f', null, null]);
    expect(peopleLine(s, { forDay: true })).toBe('2 of 4 free, 2 haven\'t added dates for this day');
    expect(peopleLine(s)).toBe('2 of 4 free, 2 haven\'t added dates');
  });
  it('withoutDates: no dates, past dates only and party replies alone are all "not added"', () => {
    const today = '2027-01-10';
    const members = ppl('a', 'b', 'c', 'd', 'e');
    const av = {
      a: { days: { '2027-02-01': 'b' } },
      b: { days: { '2026-12-01': 'b' } }, // only in the past
      c: { days: {}, vote: { '2027-01-20': 'f' } }, // only replied to a party
      d: { days: {}, repeat: { 5: 'b' } }, // a weekly pattern counts
    };
    expect(withoutDates(members, av, today).map((m) => m.uid)).toEqual(['b', 'c', 'e']);
  });
  it('the Dates tab line and the People tab count agree', () => {
    const members = ppl('a', 'b', 'c');
    const left = withoutDates(members, { a: { days: { '2027-02-01': 'b' } } }, '2027-01-10').length;
    expect(left).toBe(2);
    expect(addedDatesLine(3, 3 - left)).toBe('1 of 3 has added dates');
  });
});

describe('item 16: reminders say who they chase', () => {
  it('names up to 6 people, then nobody by name', () => {
    expect(namesList(['Mia', 'Ravi'])).toBe('Mia and Ravi');
    expect(namesList(['A', 'B', 'C', 'D', 'E', 'F'])).toBe('A, B, C, D, E and F');
    expect(namesList(['A', 'B', 'C', 'D', 'E', 'F', 'G'])).toBe('');
  });
  it('asks for the missing month when that is all they are missing', () => {
    expect(remindMessage({ names: ['Mia Jones', 'Ravi Patel'], group: 'Uni', url: 'https://x/c/1', month: 'December' }))
      .toBe('Mia and Ravi, can you add your dates for December on The Get Together for "Uni"? Then we can find a day everyone can make: https://x/c/1');
    expect(remindMessage({ names: ['Mia'], url: 'u' })).toBe('Mia, can you add your dates on The Get Together? Then we can find a day everyone can make: u');
  });
  it('the button names them', () => {
    expect(remindWho(['Mia Jones'])).toBe('Mia');
    expect(remindWho(['Mia Jones', 'Ravi'])).toBe('Mia and Ravi');
    expect(remindWho(['A', 'B', 'C', 'D', 'E'])).toBe('the 5');
  });
  it('remindMonth: only when everyone missing has dates elsewhere, for one month', () => {
    const members = ppl('a', 'b', 'c');
    const partial = scoreDay(members, { a: { days: { [DAY]: 'f' } }, b: { days: { '2026-12-05': 'b' } }, c: { days: { '2026-12-06': 'b' } } }, DAY);
    expect(partial.unanswered).toBe(2);
    expect(remindMonth(partial)).toBe('January');
    const none = scoreDay(members, { a: { days: { [DAY]: 'f' } }, b: { days: { '2026-12-05': 'b' } } }, DAY);
    expect(remindMonth(none)).toBe('');
    expect(remindMonth([partial, { ...partial, ymd: '2027-02-06' }])).toBe('');
  });
});

describe('item 27: plurals and headings', () => {
  it('has and have', () => {
    expect(hasHave(1)).toBe('has');
    expect(hasHave(2)).toBe('have');
    expect(addedDatesLine(2, 1)).toBe('1 of 2 has added dates');
    expect(addedDatesLine(4, 3)).toBe('3 of 4 have added dates');
    expect(addedDatesLine(4, 4)).toBe('All 4 have added dates');
    expect(addedDatesLine(4, 0)).toBe('Nobody has added dates yet');
    expect(addedDatesLine(1, 1)).toBe('You\'ve added your dates');
  });
  it('the top dates heading counts its rows', () => {
    expect(topTitle(5)).toBe('Top 5 best dates');
    expect(topTitle(2)).toBe('Best dates');
    expect(topTitle(1)).toBe('Best date');
  });
  it('the waiting heading is singular for one', () => {
    expect(waitingTitle(1)).toBe('Hasn\'t added dates');
    expect(waitingTitle(3)).toBe('Haven\'t added dates');
  });
  it('never "Based on 0 of 4 people"', () => {
    const s = day([null, null, null, null]);
    expect(basedOnLine([s], 4)).toBe('Nobody has added dates for all of these days yet');
    expect(basedOnLine([day(['f', 'f', null, null])], 4)).toBe('Based on 2 of 4 people · 2 haven\'t added dates for these days');
  });
});

describe('item 7 and 18: friends abroad', () => {
  const tz = process.env.TZ;
  afterEach(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });

  it('the best date is the same in London and Sydney at the same moment (UK today)', () => {
    // 2pm Thursday 3 December in the UK: 1am Friday 4 December in Sydney.
    const AT = new Date('2026-12-03T14:00:00Z');
    const members = ppl('a', 'b', 'c');
    // Everyone free on Thursday 10 and Thursday 17 December. The 10th is 7 days after the UK
    // date (enough notice) but only 6 after Sydney's, so the phone's date would skip it.
    const av = Object.fromEntries(members.map((m) => [m.uid, { mode: 'free', days: { '2026-12-10': 'f', '2026-12-17': 'f' } }]));
    const best = (today) => {
      const days = rollingMonths(today, 12).flatMap((m) => m.days);
      const { byDay } = scoreRange(members, av, days, DEFAULT_FILTERS, today);
      return topDates(byDay, { limit: 3, from: today, notice: 7 }).map((s) => s.ymd);
    };
    process.env.TZ = 'Europe/London';
    const london = best(ukTodayYmd(AT));
    process.env.TZ = 'Australia/Sydney';
    const sydney = best(ukTodayYmd(AT));
    expect(sydney).toEqual(london);
    expect(london[0]).toBe('2026-12-10');
    // What the group view used to do: the phone's own date, a day on, picks another day.
    expect(toYmd(AT)).toBe('2026-12-04');
    expect(best(toYmd(AT))[0]).toBe('2026-12-17');
  });
  it('"today" says "in the UK" only where the phone\'s own date would say otherwise', () => {
    expect(ukRelativeDay('2026-12-05', '2026-12-05', '2026-12-05')).toBe('today');
    // New York, Friday evening: Saturday in the UK.
    expect(ukRelativeDay('2026-12-05', '2026-12-05', '2026-12-04')).toBe('today in the UK');
    // Sydney, Saturday morning: still Friday in the UK.
    expect(ukRelativeDay('2026-12-05', '2026-12-04', '2026-12-05')).toBe('tomorrow in the UK');
    expect(ukRelativeDay('2026-12-20', '2026-12-04', '2026-12-05')).toBe('in 16 days');
  });
  it('the voting deadline gives the UK time and the phone\'s own abroad', () => {
    const now = Date.parse('2026-12-04T15:00:00Z');
    process.env.TZ = 'Europe/London';
    expect(deadlineWords('2026-12-04', { ukToday: '2026-12-04', now })).toBe('Friday 4 December (today)');
    process.env.TZ = 'America/New_York';
    expect(deadlineWords('2026-12-04', { ukToday: '2026-12-04', now })).toBe('Friday 4 December (today) at 11.59pm UK time, 6.59pm your time');
    process.env.TZ = 'Australia/Sydney';
    expect(deadlineWords('2026-12-04', { ukToday: '2026-12-04', now, withDay: false })).toBe('Friday 4 December at 11.59pm UK time, 10.59am Saturday your time');
  });
  it('a UK party time as the phone shows it', () => {
    process.env.TZ = 'Europe/Madrid';
    expect(yourTime('2026-12-12', '20:00')).toBe('9pm');
    process.env.TZ = 'America/New_York';
    expect(yourTime('2026-12-12', '02:30')).toBe('9.30pm Friday');
  });
});
