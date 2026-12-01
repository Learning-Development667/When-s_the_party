import { describe, it, expect } from 'vitest';
import { busyDaysFromIcs, statusesFromImport, looksLikeIcs } from '../../src/lib/icsImport.js';

const WINDOW = { from: '2027-01-01', to: '2027-12-31' };
const cal = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');

describe('reading busy days from a calendar file', () => {
  it('an all-day event takes the day, and a multi-day one takes each day (end date is exclusive)', () => {
    const r = busyDaysFromIcs(cal(
      ['SUMMARY:Holiday in Spain', 'DTSTART;VALUE=DATE:20270710', 'DTEND;VALUE=DATE:20270713'],
      ['SUMMARY:Wedding', 'DTSTART;VALUE=DATE:20270801'],
    ), WINDOW);
    expect(r.allDay).toEqual(['2027-07-10', '2027-07-11', '2027-07-12', '2027-08-01']);
    expect(r.events).toBe(2);
  });
  it('sorts timed events into evening, afternoon and morning', () => {
    const r = busyDaysFromIcs(cal(
      ['SUMMARY:Dentist', 'DTSTART:20270302T100000', 'DTEND:20270302T110000'],
      ['SUMMARY:Dinner', 'DTSTART;TZID=Europe/London:20270303T193000', 'DTEND;TZID=Europe/London:20270303T220000'],
      ['SUMMARY:Long lunch', 'DTSTART:20270304T120000', 'DTEND:20270304T180000'],
      ['SUMMARY:Runs over', 'DTSTART:20270305T160000', 'DTEND:20270305T183000'],
    ), WINDOW);
    expect(r.daytime).toEqual(['2027-03-02']);
    expect(r.afternoon).toEqual(['2027-03-04']);
    // Nothing before 1pm on either: the morning is left free (beta round 4).
    expect(r.late).toEqual(['2027-03-03', '2027-03-05']);
    expect(r.evening).toEqual([]);
  });
  it('an afternoon event is Maybe, not "free in the afternoon", and a reminder takes no day', () => {
    const r = busyDaysFromIcs(cal(
      ['SUMMARY:Kids party', 'DTSTART:20270306T140000', 'DTEND:20270306T170000'],
      ['SUMMARY:Reminder', 'DTSTART:20270307T200000', 'DTEND:20270307T200000'],
    ), WINDOW);
    expect(statusesFromImport(r)).toEqual({ '2027-03-06': 'm' });
  });
  it('a late night does not take the next day, but a real overnight stay does', () => {
    const r = busyDaysFromIcs(cal(
      ['DTSTART:20270410T200000', 'DTEND:20270411T010000'],
      ['DTSTART:20270417T180000', 'DTEND:20270418T110000'],
    ), WINDOW);
    expect(r.late).toEqual(['2027-04-10', '2027-04-17']);
    expect(r.daytime).toEqual(['2027-04-18']);
  });
  it('all-day beats evening beats daytime on the same day', () => {
    const r = busyDaysFromIcs(cal(
      ['DTSTART:20270501T090000', 'DTEND:20270501T100000'],
      ['DTSTART:20270501T190000', 'DTEND:20270501T210000'],
      ['DTSTART:20270502T190000', 'DTEND:20270502T210000'],
      ['DTSTART;VALUE=DATE:20270502'],
    ), WINDOW);
    expect(r.evening).toEqual(['2027-05-01']);
    expect(r.allDay).toEqual(['2027-05-02']);
    expect(r.daytime).toEqual([]);
  });
  it('ignores cancelled events and ones marked as free time', () => {
    const r = busyDaysFromIcs(cal(
      ['DTSTART;VALUE=DATE:20270601', 'STATUS:CANCELLED'],
      ['DTSTART;VALUE=DATE:20270602', 'TRANSP:TRANSPARENT'],
      ['DTSTART;VALUE=DATE:20270603', 'TRANSP:OPAQUE'],
    ), WINDOW);
    expect(r.allDay).toEqual(['2027-06-03']);
  });
  it('repeats weekly on chosen days until an end date, skipping exceptions', () => {
    const r = busyDaysFromIcs(cal(
      ['SUMMARY:Football', 'DTSTART:20270105T190000', 'DTEND:20270105T210000', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270121T235959Z', 'EXDATE:20270112T190000'],
    ), WINDOW);
    expect(r.late).toEqual(['2027-01-05', '2027-01-07', '2027-01-14', '2027-01-19', '2027-01-21']);
    expect(r.events).toBe(1);
  });
  it('repeats a set number of times, and every other week', () => {
    const r = busyDaysFromIcs(cal(
      ['DTSTART;VALUE=DATE:20270104', 'RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3'],
      ['DTSTART;VALUE=DATE:20270301', 'RRULE:FREQ=DAILY;COUNT=3'],
    ), WINDOW);
    expect(r.allDay).toEqual(['2027-01-04', '2027-01-18', '2027-02-01', '2027-03-01', '2027-03-02', '2027-03-03']);
  });
  it('repeats monthly by date and by "second Tuesday", and yearly', () => {
    const r = busyDaysFromIcs(cal(
      ['DTSTART;VALUE=DATE:20270115', 'RRULE:FREQ=MONTHLY;COUNT=3'],
      ['DTSTART;VALUE=DATE:20270608', 'RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3'],
      ['DTSTART;VALUE=DATE:20270730', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=2'],
      ['DTSTART;VALUE=DATE:20200914', 'RRULE:FREQ=YEARLY'],
    ), WINDOW);
    expect(r.allDay).toEqual(['2027-01-15', '2027-02-15', '2027-03-15', '2027-06-08', '2027-07-13', '2027-07-30', '2027-08-10', '2027-08-27', '2027-09-14']);
  });
  it('keeps only days inside the window, including repeats that began years ago', () => {
    const r = busyDaysFromIcs(cal(
      ['DTSTART;VALUE=DATE:20261230', 'DTEND;VALUE=DATE:20270103'],
      ['DTSTART:20190107T180000', 'DTEND:20190107T200000', 'RRULE:FREQ=WEEKLY'],
    ), { from: '2027-01-01', to: '2027-01-14' });
    expect(r.allDay).toEqual(['2027-01-01', '2027-01-02']);
    expect(r.late).toEqual(['2027-01-04', '2027-01-11']);
  });
  it('copes with folded lines, durations and universal time', () => {
    const text = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:A very long title that has been fol\r\n ded across two lines\r\nDTSTART:2027091\r\n 5T190000\r\nDURATION:PT2H30M\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20270916T120000Z\r\nDTEND:20270916T130000Z\r\nEND:VEVENT\r\nEND:VCALENDAR';
    const r = busyDaysFromIcs(text, WINDOW);
    expect(r.late).toEqual(['2027-09-15']);
    expect(r.daytime).toEqual(['2027-09-16']);
  });
  it('never carries any diary information: only dates come out', () => {
    const r = busyDaysFromIcs(cal(
      ['SUMMARY:Secret hospital appointment', 'LOCATION:St Elsewhere', 'DESCRIPTION:Bring the letter', 'ATTENDEE;CN=Dr Jones:mailto:dr@example.com', 'URL:https://example.com/x', 'DTSTART:20270302T100000', 'DTEND:20270302T110000'],
    ), WINDOW);
    const everything = JSON.stringify(r) + JSON.stringify(statusesFromImport(r));
    for (const secret of ['Secret', 'hospital', 'Elsewhere', 'letter', 'Jones', 'example.com']) expect(everything).not.toContain(secret);
    expect(Object.keys(r).sort()).toEqual(['afternoon', 'allDay', 'allDayFree', 'daytime', 'evening', 'events', 'late']);
    expect(everything).toMatch(/^[\[\]{}",:a-zA-Z0-9-]*$/);
  });
  it('turns the lists into statuses, with each kind optional', () => {
    const found = { allDay: ['2027-01-01'], evening: ['2027-01-02'], daytime: ['2027-01-03'], events: 3 };
    expect(statusesFromImport(found)).toEqual({ '2027-01-01': 'b', '2027-01-02': 'b', '2027-01-03': 'e' });
    expect(statusesFromImport(found, { daytime: false })).toEqual({ '2027-01-01': 'b', '2027-01-02': 'b' });
    expect(statusesFromImport(found, { allDay: false, evening: false })).toEqual({ '2027-01-03': 'e' });
  });
  it('recognises a calendar file and survives rubbish', () => {
    expect(looksLikeIcs('BEGIN:VCALENDAR\r\nVERSION:2.0')).toBe(true);
    expect(looksLikeIcs('<html>')).toBe(false);
    expect(busyDaysFromIcs('not a calendar at all', WINDOW)).toEqual({ allDay: [], evening: [], late: [], afternoon: [], daytime: [], allDayFree: [], events: 0 });
    expect(busyDaysFromIcs(cal(['DTSTART:garbage'], ['RRULE:FREQ=WEEKLY']), WINDOW).events).toBe(0);
  });
});

describe('sorting busy spans from the phone calendar', () => {
  const at = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi);
  it('uses the same rules as the file reader', async () => {
    const { busyDaysFromSpans } = await import('../../src/lib/icsImport.js');
    const r = busyDaysFromSpans([
      { start: at(2027, 7, 10), end: at(2027, 7, 13), allDay: true },
      { start: at(2027, 3, 2, 10), end: at(2027, 3, 2, 11), allDay: false },
      { start: at(2027, 3, 3, 19, 30), end: at(2027, 3, 3, 22), allDay: false },
      { start: at(2027, 4, 10, 20), end: at(2027, 4, 11, 1), allDay: false },
      { start: at(2020, 1, 1), end: at(2020, 1, 2), allDay: true },
      { start: 'not a date', end: at(2027, 1, 1), allDay: false },
      { start: at(2027, 5, 2, 12), end: at(2027, 5, 2, 9), allDay: false },
    ], WINDOW);
    expect(r).toEqual({ allDay: ['2027-07-10', '2027-07-11', '2027-07-12'], evening: [], late: ['2027-03-03', '2027-04-10'], afternoon: [], daytime: ['2027-03-02'], allDayFree: [], events: 4 });
  });

  // Beta round 4: late and night shifts leave the morning free.
  it('a late shift, a twilight shift and the first night of a night shift come in as AM free', async () => {
    const { busyDaysFromSpans } = await import('../../src/lib/icsImport.js');
    const r = busyDaysFromSpans([
      { start: at(2026, 12, 7, 14), end: at(2026, 12, 7, 22), allDay: false }, // late shift
      { start: at(2026, 12, 8, 17), end: at(2026, 12, 8, 21), allDay: false }, // twilight shift
      { start: at(2026, 12, 11, 19, 30), end: at(2026, 12, 12, 8), allDay: false }, // a single night
      { start: at(2026, 12, 14, 13), end: at(2026, 12, 14, 18, 30), allDay: false }, // from 1pm exactly
      { start: at(2026, 12, 15, 12, 30), end: at(2026, 12, 15, 21), allDay: false }, // lunchtime start: busy
    ], { from: '2026-12-01', to: '2027-11-30' });
    expect(r.late).toEqual(['2026-12-07', '2026-12-08', '2026-12-11', '2026-12-14']);
    expect(r.evening).toEqual(['2026-12-15']);
    expect(r.daytime).toEqual(['2026-12-12']); // the morning after, home by 8am: PM free
    expect(statusesFromImport(r)).toEqual({
      '2026-12-07': 'a', '2026-12-08': 'a', '2026-12-11': 'a', '2026-12-12': 'e', '2026-12-14': 'a', '2026-12-15': 'b',
    });
    expect(statusesFromImport(r, { late: false })).toEqual({ '2026-12-12': 'e', '2026-12-15': 'b' });
  });
  it('a run of night shifts keeps the middle days busy, and anything before 1pm makes a long day', async () => {
    const { busyDaysFromSpans } = await import('../../src/lib/icsImport.js');
    const r = busyDaysFromSpans([
      { start: at(2026, 12, 11, 19, 30), end: at(2026, 12, 12, 8), allDay: false },
      { start: at(2026, 12, 12, 19, 30), end: at(2026, 12, 13, 8), allDay: false },
      { start: at(2026, 12, 20, 9), end: at(2026, 12, 20, 10), allDay: false }, // dentist in the morning
      { start: at(2026, 12, 20, 14), end: at(2026, 12, 20, 22), allDay: false }, // then a late shift
    ], { from: '2026-12-01', to: '2027-11-30' });
    expect(statusesFromImport(r)).toEqual({ '2026-12-11': 'a', '2026-12-12': 'b', '2026-12-13': 'e', '2026-12-20': 'b' });
  });

  // Beta round 4: calendar apps often make all-day events free, trips included.
  it('brings in all-day events shown as free, flagged, but never timed ones', async () => {
    const { busyDaysFromSpans, daysFound } = await import('../../src/lib/icsImport.js');
    const r = busyDaysFromSpans([
      { start: at(2027, 7, 10), end: at(2027, 7, 13), allDay: true, free: true }, // a week in Spain, shown as free
      { start: at(2027, 7, 12, 19), end: at(2027, 7, 12, 22), allDay: false }, // and a dinner while there
      { start: at(2027, 7, 20), end: at(2027, 7, 21), allDay: true, free: true }, // bin day
      { start: at(2027, 7, 21), end: at(2027, 7, 22), allDay: true }, // a busy all-day event
      { start: at(2027, 7, 21), end: at(2027, 7, 22), allDay: true, free: true }, // and a free one the same day
      { start: at(2027, 7, 25, 10), end: at(2027, 7, 25, 12), allDay: false, free: true }, // a timed free slot
    ], WINDOW);
    expect(r.allDayFree).toEqual(['2027-07-10', '2027-07-11', '2027-07-12', '2027-07-20']);
    expect(r.allDay).toEqual(['2027-07-21']);
    expect(r.late).toEqual(['2027-07-12']);
    expect(r.daytime).toEqual([]);
    expect(daysFound(r)).toBe(5);
    expect(statusesFromImport(r)).toEqual({ '2027-07-10': 'b', '2027-07-11': 'b', '2027-07-12': 'b', '2027-07-20': 'b', '2027-07-21': 'b' });
    // Switched off, the dinner still counts on its own.
    expect(statusesFromImport(r, { allDayFree: false })).toEqual({ '2027-07-12': 'a', '2027-07-21': 'b' });
  });
});
