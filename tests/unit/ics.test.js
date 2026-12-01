import { describe, it, expect } from 'vitest';
import { buildIcs, icsFileName } from '../../src/lib/ics.js';

const base = { id: 'p1', title: 'Summer bash; bring a bottle, please', date: '2027-06-12', place: 'The Garden, 1 High St', details: 'Line one\nLine two', url: 'https://example.web.app/c/a/party/p1', calendarName: "When's the Party", now: new Date(Date.UTC(2026, 10, 28, 12, 0, 0)) };

describe('ics', () => {
  it('builds a timed event at UK time (written as universal time), three hours long', () => {
    const ics = buildIcs({ ...base, time: '19:30' });
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    // 12 June is British Summer Time: 7:30pm in London is 6:30pm universal time.
    expect(ics).toContain('DTSTART:20270612T183000Z\r\n');
    expect(ics).toContain('DTEND:20270612T213000Z\r\n');
    expect(ics).toContain('DTSTAMP:20261128T120000Z');
    expect(ics).toContain('UID:p1@the-get-together');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
  it('builds an all-day event when there is no time', () => {
    const ics = buildIcs({ ...base, time: '' });
    expect(ics).toContain('DTSTART;VALUE=DATE:20270612');
    expect(ics).toContain('DTEND;VALUE=DATE:20270613');
  });
  it('escapes commas, semicolons and new lines', () => {
    const ics = buildIcs({ ...base, time: '19:30' });
    expect(ics).toContain('SUMMARY:Summer bash\\; bring a bottle\\, please');
    expect(ics).toContain('LOCATION:The Garden\\, 1 High St');
    expect(ics.replace(/\r\n /g, '')).toContain('DESCRIPTION:Line one\\nLine two\\n\\nPlanned with');
  });
  it('folds long lines to 75 bytes', () => {
    const ics = buildIcs({ ...base, time: '19:30', details: 'x'.repeat(300) });
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it('an event that runs past midnight ends the next day', () => {
    expect(buildIcs({ ...base, time: '23:30' })).toContain('DTEND:20270613T013000Z');
  });
  it('in winter UK time is universal time', () => {
    const ics = buildIcs({ ...base, date: '2027-01-15', time: '19:00' });
    expect(ics).toContain('DTSTART:20270115T190000Z');
    expect(ics).toContain('DTEND:20270115T220000Z');
  });
  it('makes a tidy file name', () => {
    expect(icsFileName('Sam\'s 40th!')).toBe('sam-s-40th.ics');
    expect(icsFileName('')).toBe('party.ics');
  });
});
