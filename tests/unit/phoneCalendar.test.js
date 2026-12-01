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
  const first = importOnce({ days: {} }, { days: {} }, { 1: true, 2: true, 3: false }, IMPORT_KINDS);

  it('the first import brings in the trip from the Holidays calendar and the flagged bin day', () => {
    expect(Object.keys(first.pic.plan.add)).toContain('2027-07-10');
    expect(first.pic.plan.add['2026-12-10']).toBe('b');
    expect(first.pic.whatsOn['2026-12-10'][0].time).toBe('All day, shown as free');
    expect(first.pic.plan.add['2027-01-08']).toBe('m');
  });

  it('a calendar switched off next time is never offered for clearing (R4-9)', () => {
    const again = importOnce(first.next, first.record, defaultCalendarChoice(calendars), IMPORT_KINDS);
    expect(again.pic.plan.clear).toEqual([]);
    expect(again.pic.plan.add).toEqual({});
    // And the record still has the trip, so a later import can tidy it up.
    expect(again.record.days['2027-07-12']).toBe('b');
  });

  it('a kind of event switched off is never offered for clearing either (R4-9)', () => {
    const again = importOnce(first.next, first.record, { 1: true, 2: true }, { ...IMPORT_KINDS, afternoon: false });
    expect(again.pic.plan.clear).toEqual([]);
  });

  it('but a day with really nothing on now is offered for clearing', () => {
    const gone = spans.filter((s) => s.title !== 'Dentist');
    const pic = importPicture({ spans: gone, on: { 1: true, 2: true }, use: IMPORT_KINDS, av: first.next, record: first.record, from: FROM, to: TO });
    expect(pic.plan.clear).toEqual(['2027-01-08']);
  });

  it('anything still on in a calendar that\'s switched off keeps the day: a reminder kept beats a trip wiped', () => {
    const sameDay = [span(at(2027, 3, 3, 19), at(2027, 3, 3, 23), { calId: '1', title: 'Gig' }), spans[3]];
    const one = importPicture({ spans: sameDay, on: { 1: true, 3: false }, use: IMPORT_KINDS, av: { days: {} }, record: { days: {} }, from: FROM, to: TO });
    const av = applyBrush({ days: {} }, '2027-03-03', one.plan.add['2027-03-03']);
    const record = { days: nextRecord({ days: {} }, { days: {} }, av, { added: one.plan.add, today: FROM }) };
    const two = importPicture({ spans: [spans[3]], on: { 1: true, 3: false }, use: IMPORT_KINDS, av, record, from: FROM, to: TO });
    expect(two.plan.clear).toEqual([]);
    const three = importPicture({ spans: [], on: { 1: true, 3: false }, use: IMPORT_KINDS, av, record, from: FROM, to: TO });
    expect(three.plan.clear).toEqual(['2027-03-03']);
  });

  it('a day set back to Free by hand stays Free on the next import (R4-10)', () => {
    const handFree = applyBrush(first.next, '2026-12-10', 'clear');
    expect(handFree.days['2026-12-10']).toBeUndefined();
    const again = importOnce(handFree, first.record, { 1: true, 2: true }, IMPORT_KINDS);
    expect(again.pic.plan.add).not.toHaveProperty('2026-12-10');
    expect(again.pic.plan.clear).not.toContain('2026-12-10');
    expect(again.record.days['2026-12-10']).toBe('B');
    // And the import after that, too.
    const third = importOnce(again.next, again.record, { 1: true, 2: true }, IMPORT_KINDS);
    expect(third.pic.plan.add).toEqual({});
  });

  it('a day unticked in Check the days isn\'t offered again (R4-10)', () => {
    const one = importOnce({ days: {} }, { days: {} }, { 1: true, 2: true }, IMPORT_KINDS, { skip: ['2026-12-10'] });
    expect(one.next.days['2026-12-10']).toBeUndefined();
    expect(one.record.days['2026-12-10']).toBe('B');
    const two = importOnce(one.next, one.record, { 1: true, 2: true }, IMPORT_KINDS);
    expect(two.pic.plan.add).toEqual({});
  });

  it('a day said no to is offered again when what\'s on it changes, and forgotten once it\'s empty', () => {
    const one = importOnce({ days: {} }, { days: {} }, { 1: true }, IMPORT_KINDS, { skip: ['2027-01-08'] });
    expect(one.record.days['2027-01-08']).toBe('M');
    const longer = [span(at(2027, 1, 8, 9), at(2027, 1, 8, 22), { calId: '1', title: 'Work do' })];
    const changed = importPicture({ spans: longer, on: { 1: true }, use: IMPORT_KINDS, av: one.next, record: one.record, from: FROM, to: TO });
    expect(changed.plan.add).toEqual({ '2027-01-08': 'b' });
    const empty = importPicture({ spans: [], on: { 1: true }, use: IMPORT_KINDS, av: one.next, record: one.record, from: FROM, to: TO });
    expect(nextRecord(one.next, one.record, one.next, { everything: empty.everything, today: FROM })).not.toHaveProperty('2027-01-08');
    expect(nextRecord(one.next, one.record, one.next, { everything: changed.everything, today: FROM })['2027-01-08']).toBe('M');
  });

  it('starts with the switches chosen last time on this phone, and defaults for new calendars', () => {
    const saved = { on: { 2: true, 1: false, gone: true }, use: { afternoon: false, nonsense: 3 } };
    const start = startingChoice([...calendars, { id: '4', name: 'Football', kind: 'subscribed' }], saved);
    expect(start.on).toEqual({ 1: false, 2: true, 3: false, 4: false });
    expect(start.use).toEqual({ ...IMPORT_KINDS, afternoon: false });
    expect(startingChoice(calendars, null)).toEqual({ on: defaultCalendarChoice(calendars), use: IMPORT_KINDS });
  });

});
