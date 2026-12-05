import { describe, it, expect } from 'vitest';
import { defaultCalendarChoice, spansInCalendars, startingChoice, eventsByDay, timeLabel, countByCalendar, importPicture, IMPORT_KINDS } from '../../src/lib/phoneCalendar.js';
import { applyBrush } from '../../src/lib/scoring.js';
import { nextRecord } from '../../src/lib/reimport.js';

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const span = (start, end, extra = {}) => ({ start, end, allDay: false, title: 'Dentist', calId: 'home', ...extra });

describe('phone calendar helpers', () => {
  it('switches birthdays, holidays and subscribed calendars off by default', () => {
    expect(defaultCalendarChoice([
      { id: 'home', kind: 'own' }, { id: 'bd', kind: 'birthdays' }, { id: 'hol', kind: 'holidays' }, { id: 'sub', kind: 'subscribed' },
    ])).toEqual({ home: true, bd: false, hol: false, sub: false });
  });

  it('keeps only events in calendars that are on', () => {
    const spans = [span(at(2027, 1, 5, 10), at(2027, 1, 5, 11)), span(at(2027, 1, 6), at(2027, 1, 7), { allDay: true, calId: 'bd', title: 'Sam' })];
    expect(spansInCalendars(spans, { home: true, bd: false })).toHaveLength(1);
    expect(countByCalendar(spans)).toEqual({ home: 1, bd: 1 });
  });

  it('labels times in plain words', () => {
    expect(timeLabel(span(at(2027, 1, 5, 10), at(2027, 1, 5, 11, 30)))).toBe('10am to 11.30am');
    expect(timeLabel({ allDay: true })).toBe('All day');
    expect(timeLabel({ allDay: true, free: true })).toBe('All day, shown as free');
  });

  it('shows a reminder (no length) as just its time, never "9am to 9am" (beta round 4)', () => {
    expect(timeLabel(span(at(2027, 1, 14, 9), at(2027, 1, 14, 9)))).toBe('9am');
    const byDay = eventsByDay([span(at(2027, 1, 14, 9), at(2027, 1, 14, 9), { title: 'Bins out' })], { from: '2027-01-01', to: '2027-01-31' });
    expect(byDay['2027-01-14']).toEqual([{ title: 'Bins out', time: '9am', calId: 'home', allDay: false, free: false }]);
  });

  it('puts each event on the days it covers, but not the morning after a late night', () => {
    const byDay = eventsByDay([
      span(at(2027, 1, 5, 19), at(2027, 1, 6, 1), { title: 'Party' }),
      span(at(2027, 1, 5, 9), at(2027, 1, 5, 10), { title: 'Dentist' }),
      span(at(2027, 1, 8), at(2027, 1, 10), { allDay: true, title: 'Away' }),
    ], { from: '2027-01-01', to: '2027-01-31' });
    expect(byDay['2027-01-05'].map((e) => e.title)).toEqual(['Dentist', 'Party']);
    expect(byDay['2027-01-06']).toBeUndefined();
    expect(Object.keys(byDay).filter((d) => byDay[d][0].title === 'Away')).toEqual(['2027-01-08', '2027-01-09']);
  });
});

// Beta round 4: importing again never undoes a choice the person made.
describe('importing from the phone, again', () => {
  const FROM = '2026-12-01'; const TO = '2027-11-30';
  const calendars = [{ id: '1', name: 'Personal', kind: 'own' }, { id: '2', name: 'Holidays', kind: 'holidays' }, { id: '3', name: 'Birthdays', kind: 'birthdays' }];
  const spans = [
    span(at(2027, 7, 10), at(2027, 7, 17), { allDay: true, calId: '2', title: 'Spain' }),
    span(at(2027, 1, 8, 14), at(2027, 1, 8, 16), { calId: '1', title: 'Dentist' }),
    span(at(2026, 12, 10), at(2026, 12, 11), { allDay: true, free: true, calId: '1', title: 'Bin day' }),
    span(at(2027, 3, 3), at(2027, 3, 4), { allDay: true, calId: '3', title: 'Sam' }),
  ];
  const importOnce = (av, record, on, use, { skip = [] } = {}) => {
    const pic = importPicture({ spans, on, use, av, record, from: FROM, to: TO });
    const add = Object.fromEntries(Object.entries(pic.plan.add).filter(([d]) => !skip.includes(d)));
    const skipped = Object.fromEntries(skip.map((d) => [d, pic.plan.add[d]]));
    let next = av;
    for (const [d, s] of Object.entries(add)) next = applyBrush(next, d, s);
    return { pic, next, record: { days: nextRecord(av, record, next, { added: add, cleared: pic.plan.clear, skipped, everything: pic.everything, today: FROM }) } };
  };
  const ALL = { ...IMPORT_KINDS, allDayFree: true };
  const first = importOnce({ days: {} }, { days: {} }, { 1: true, 2: true, 3: false }, ALL);

  it('the first import brings in the trip from the Holidays calendar and the flagged bin day', () => {
    expect(Object.keys(first.pic.plan.add)).toContain('2027-07-10');
    expect(first.pic.plan.add['2026-12-10']).toBe('b');
    expect(first.pic.whatsOn['2026-12-10'][0].time).toBe('All day, shown as free');
    expect(first.pic.plan.add['2027-01-08']).toBe('m');
  });

  it('all-day events shown as free start switched off: they are mostly information (Mark, Dec 2026)', () => {
    expect(IMPORT_KINDS.allDayFree).toBe(false);
    const pic = importPicture({ spans, on: { 1: true, 2: false, 3: false }, use: IMPORT_KINDS, av: { days: {} }, record: { days: {} }, from: FROM, to: TO });
    expect(pic.plan.add).toEqual({ '2027-01-08': 'm' });
  });

  it('a calendar switched off next time offers its days for clearing, showing what is still on them (Mark, Dec 2026)', () => {
    const again = importOnce(first.next, first.record, defaultCalendarChoice(calendars), ALL);
    expect(again.pic.plan.clear).toEqual(['2027-07-10', '2027-07-11', '2027-07-12', '2027-07-13', '2027-07-14', '2027-07-15', '2027-07-16']);
    expect(again.pic.stillOn['2027-07-10']).toEqual([expect.objectContaining({ title: 'Spain', calId: '2' })]);
    expect(again.pic.plan.add).toEqual({});
  });

  it('a kind of event switched off offers its days for clearing too', () => {
    const again = importOnce(first.next, first.record, { 1: true, 2: true }, IMPORT_KINDS);
    expect(again.pic.plan.clear).toEqual(['2026-12-10']);
    expect(again.pic.stillOn['2026-12-10'][0].title).toBe('Bin day');
  });

  it('but a day with really nothing on now is offered for clearing', () => {
    const gone = spans.filter((s) => s.title !== 'Dentist');
    const pic = importPicture({ spans: gone, on: { 1: true, 2: true }, use: ALL, av: first.next, record: first.record, from: FROM, to: TO });
    expect(pic.plan.clear).toEqual(['2027-01-08']);
  });

  it('a day with plans in a calendar switched on stays, even if a switched-off calendar has it too', () => {
    const sameDay = [span(at(2027, 3, 3, 19), at(2027, 3, 3, 23), { calId: '1', title: 'Gig' }), spans[3]];
    const one = importPicture({ spans: sameDay, on: { 1: true, 3: false }, use: ALL, av: { days: {} }, record: { days: {} }, from: FROM, to: TO });
    const av = applyBrush({ days: {} }, '2027-03-03', one.plan.add['2027-03-03']);
    const record = { days: nextRecord({ days: {} }, { days: {} }, av, { added: one.plan.add, today: FROM }) };
    expect(importPicture({ spans: sameDay, on: { 1: true, 3: false }, use: ALL, av, record, from: FROM, to: TO }).plan.clear).toEqual([]);
    const two = importPicture({ spans: [spans[3]], on: { 1: true, 3: false }, use: ALL, av, record, from: FROM, to: TO });
    expect(two.plan.clear).toEqual(['2027-03-03']);
    expect(two.stillOn['2027-03-03'][0].title).toBe('Sam');
  });

  it('a day set back to Free by hand stays Free on the next import (R4-10)', () => {
    const handFree = applyBrush(first.next, '2026-12-10', 'clear');
    expect(handFree.days['2026-12-10']).toBeUndefined();
    const again = importOnce(handFree, first.record, { 1: true, 2: true }, ALL);
    expect(again.pic.plan.add).not.toHaveProperty('2026-12-10');
    expect(again.pic.plan.clear).not.toContain('2026-12-10');
    expect(again.record.days['2026-12-10']).toBe('B');
    // And the import after that, too.
    const third = importOnce(again.next, again.record, { 1: true, 2: true }, ALL);
    expect(third.pic.plan.add).toEqual({});
  });

  it('a day unticked in Check the days isn\'t offered again (R4-10)', () => {
    const one = importOnce({ days: {} }, { days: {} }, { 1: true, 2: true }, ALL, { skip: ['2026-12-10'] });
    expect(one.next.days['2026-12-10']).toBeUndefined();
    expect(one.record.days['2026-12-10']).toBe('B');
    const two = importOnce(one.next, one.record, { 1: true, 2: true }, ALL);
    expect(two.pic.plan.add).toEqual({});
  });

  it('a day said no to is offered again when what\'s on it changes, and forgotten once it\'s empty', () => {
    const one = importOnce({ days: {} }, { days: {} }, { 1: true }, ALL, { skip: ['2027-01-08'] });
    expect(one.record.days['2027-01-08']).toBe('M');
    const longer = [span(at(2027, 1, 8, 9), at(2027, 1, 8, 22), { calId: '1', title: 'Work do' })];
    const changed = importPicture({ spans: longer, on: { 1: true }, use: ALL, av: one.next, record: one.record, from: FROM, to: TO });
    expect(changed.plan.add).toEqual({ '2027-01-08': 'b' });
    const empty = importPicture({ spans: [], on: { 1: true }, use: ALL, av: one.next, record: one.record, from: FROM, to: TO });
    expect(nextRecord(one.next, one.record, one.next, { everything: empty.everything, today: FROM })).not.toHaveProperty('2027-01-08');
    expect(nextRecord(one.next, one.record, one.next, { everything: changed.everything, today: FROM })['2027-01-08']).toBe('M');
  });

  it('starts with the switches chosen last time on this phone, and defaults for new calendars', () => {
    const saved = { v: 2, on: { 2: true, 1: false, gone: true }, use: { afternoon: false, nonsense: 3 } };
    const start = startingChoice([...calendars, { id: '4', name: 'Football', kind: 'subscribed' }], saved);
    expect(start.on).toEqual({ 1: false, 2: true, 3: false, 4: false });
    expect(start.use).toEqual({ ...IMPORT_KINDS, afternoon: false });
    expect(startingChoice(calendars, null)).toEqual({ on: defaultCalendarChoice(calendars), use: IMPORT_KINDS });
    // Saved by v2 or later: all-day shown as free is kept as chosen.
    expect(startingChoice(calendars, { v: 2, use: { allDayFree: true } }).use.allDayFree).toBe(true);
  });

  it('a choice saved before v1.12.72 starts all-day shown as free off once, keeping everything else', () => {
    const old = { on: { 3: true }, use: { allDayFree: true, late: false } };
    const start = startingChoice(calendars, old);
    expect(start.use).toEqual({ ...IMPORT_KINDS, late: false });
    expect(start.on[3]).toBe(true);
  });

});
