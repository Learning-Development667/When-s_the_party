import { describe, it, expect } from 'vitest';
import { easterSunday, specialDays, parseBankHolidays, bankHolidayLabel, parseF1, birthdayIn, buildMarks, nthWeekday } from '../../src/lib/overlays.js';

describe('computed days', () => {
  it('Easter Sunday', () => {
    expect(easterSunday(2025)).toBe('2025-04-20');
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
    expect(easterSunday(2038)).toBe('2038-04-25');
  });
  it('Mothering Sunday is three weeks before Easter, Father\'s Day the third Sunday of June', () => {
    const days = Object.fromEntries(specialDays(2027).map((s) => [s.label, s.date]));
    expect(days['Mothering Sunday']).toBe('2027-03-07');
    expect(days['Father\'s Day']).toBe('2027-06-20');
    expect(days['Christmas Day']).toBe('2027-12-25');
    expect(days['Boxing Day']).toBe('2027-12-26');
    expect(days['New Year\'s Eve']).toBe('2027-12-31');
    expect(nthWeekday(2026, 6, 0, 3)).toBe('2026-06-21');
  });
});

describe('bank holidays', () => {
  const json = {
    'england-and-wales': { division: 'england-and-wales', events: [{ title: 'New Year’s Day', date: '2027-01-01' }, { title: 'Summer bank holiday', date: '2027-08-30' }] },
    scotland: { division: 'scotland', events: [{ title: 'New Year’s Day', date: '2027-01-01' }, { title: '2nd January', date: '2027-01-04' }, { title: 'Summer bank holiday', date: '2027-08-02' }] },
    'northern-ireland': { division: 'northern-ireland', events: [{ title: 'New Year’s Day', date: '2027-01-01' }, { title: 'Summer bank holiday', date: '2027-08-30' }, { title: 'junk', date: 'soon' }] },
  };
  it('merges the nations and labels each one', () => {
    const rows = parseBankHolidays(json);
    expect(rows).toHaveLength(4);
    expect(bankHolidayLabel(rows[0])).toBe('Bank holiday: New Year’s Day (all of the UK)');
    // 2 January 2027 is a Saturday, so Monday the 4th is the substitute day.
    expect(bankHolidayLabel(rows[1])).toBe('Bank holiday: 2nd January, substitute day (Scotland)');
    expect(bankHolidayLabel(rows[2])).toBe('Bank holiday: Summer bank holiday (Scotland)');
    expect(bankHolidayLabel(rows[3])).toBe('Bank holiday: Summer bank holiday (England and Wales and Northern Ireland)');
  });
});

describe('substitute days and short names', () => {
  const json = { 'england-and-wales': { events: [
    { title: 'Christmas Day', date: '2026-12-25', notes: '' },
    { title: 'Boxing Day', date: '2026-12-28', notes: 'Substitute day' },
  ] } };
  it('keeps GOV.UK\'s substitute note and shows that day as "Bank holiday", so Boxing Day isn\'t on two days', () => {
    const rows = parseBankHolidays(json);
    expect(rows[1].n).toBe('Substitute day');
    expect(rows[0].n).toBe(undefined);
    const marks = buildMarks({ from: '2026-12-01', to: '2026-12-31', bank: rows, toggles: {} });
    expect(marks['2026-12-28'][0].bar).toBe('Bank holiday');
    expect(marks['2026-12-28'][0].label).toBe('Bank holiday: Boxing Day, substitute day (England and Wales)');
    expect(marks['2026-12-26'].map((m) => m.bar)).toEqual(['Boxing Day']);
    expect(marks['2026-12-26'][0].short).toBe('Boxing');
  });
  it('rows saved before the note was kept are still recognised by their date', () => {
    const marks = buildMarks({ from: '2026-12-01', to: '2026-12-31', bank: [{ d: '2026-12-28', t: 'Boxing Day', v: ['england-and-wales'] }], toggles: {} });
    expect(marks['2026-12-28'][0].bar).toBe('Bank holiday');
  });
  it('short names for the smallest phones', () => {
    const marks = buildMarks({ from: '2027-06-01', to: '2027-06-30', members: [{ displayName: 'Gina Smith', birthday: { d: 3, m: 6 } }], toggles: {} });
    expect(marks['2027-06-20'][0].short).toBe('Father\'s');
    expect(marks['2027-06-03'][0].short).toBe('Gina\'s');
  });
});

describe('F1', () => {
  const json = { MRData: { RaceTable: { Races: [
    { raceName: 'British Grand Prix', date: '2027-07-04', FirstPractice: { date: '2027-07-02' }, Circuit: { circuitName: 'Silverstone Circuit' } },
    { raceName: 'Las Vegas Grand Prix', date: '2027-11-20', FirstPractice: { date: '2027-11-18' }, Circuit: { circuitName: 'Las Vegas Strip' } },
    { raceName: 'No Sessions Grand Prix', date: '2027-09-05' },
    { raceName: 'Broken', date: 'tbc' },
  ] } } };
  it('reads race weekends from first practice to race day', () => {
    const races = parseF1(json);
    expect(races).toEqual([
      { n: 'British Grand Prix', s: '2027-07-02', e: '2027-07-04', c: 'Silverstone Circuit' },
      { n: 'No Sessions Grand Prix', s: '2027-09-03', e: '2027-09-05', c: '' },
      { n: 'Las Vegas Grand Prix', s: '2027-11-18', e: '2027-11-20', c: 'Las Vegas Strip' },
    ]);
  });
});

describe('markers', () => {
  const members = [{ displayName: 'Sam', birthday: { d: 14, m: 6 } }, { displayName: 'Leap', birthday: { d: 29, m: 2 } }, { displayName: 'None', birthday: null }];
  const f1 = [{ n: 'British Grand Prix', s: '2027-07-02', e: '2027-07-04', c: '' }];
  const bank = [{ d: '2027-08-30', t: 'Summer bank holiday', v: ['england-and-wales', 'northern-ireland'] }];
  const all = buildMarks({ from: '2026-11-01', to: '2027-10-31', f1, bank, members, toggles: {} });
  it('birthdays, with 29 February falling back to the 28th', () => {
    expect(birthdayIn(2027, { d: 29, m: 2 })).toBe('2027-02-28');
    expect(birthdayIn(2028, { d: 29, m: 2 })).toBe('2028-02-29');
    expect(all['2027-06-14']).toMatchObject([{ type: 'birthday', label: 'Sam\'s birthday' }]);
    expect(all['2027-02-28']).toMatchObject([{ type: 'birthday', label: 'Leap\'s birthday' }]);
  });
  it('marks all three days of a race weekend', () => {
    expect(all['2027-07-02'][0].label).toBe('F1: British Grand Prix weekend');
    expect(all['2027-07-04'][0].label).toBe('F1: British Grand Prix (race day)');
  });
  it('special days and bank holidays inside the range only', () => {
    expect(all['2026-12-25'].map((m) => m.type)).toEqual(['special']);
    expect(all['2027-08-30'][0].type).toBe('bank');
    expect(all['2027-12-25']).toBeUndefined();
  });
  it('each layer can be switched off', () => {
    const off = buildMarks({ from: '2026-11-01', to: '2027-10-31', f1, bank, members, toggles: { f1: false, bankHolidays: false, special: false, birthdays: false } });
    expect(Object.keys(off)).toHaveLength(0);
    const only = buildMarks({ from: '2026-11-01', to: '2027-10-31', f1, bank, members, toggles: { f1: false, bankHolidays: false, special: false } });
    expect(Object.values(only).flat().every((m) => m.type === 'birthday')).toBe(true);
  });
});
