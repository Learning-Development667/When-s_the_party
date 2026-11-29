import { describe, it, expect } from 'vitest';
import { defaultCalendarChoice, spansInCalendars, eventsByDay, timeLabel, countByCalendar } from '../../src/lib/phoneCalendar.js';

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
