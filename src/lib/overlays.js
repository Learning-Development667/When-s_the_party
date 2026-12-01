// Calendar layers: F1 race weekends, UK bank holidays, special days and birthdays.
// Pure functions, shared by the app and the scheduled job, covered by unit tests.
import { addDays, dowOf, ymdOf, daysInMonth, rangeOf } from './dates.js';

export const OVERLAY_TYPES = [
  { key: 'bankHolidays', type: 'bank', name: 'UK bank holidays', hint: 'England and Wales, Scotland and Northern Ireland' },
  { key: 'special', type: 'special', name: 'Special days', hint: 'Christmas, Boxing Day, New Year\'s Eve, Easter, Mothering Sunday, Father\'s Day' },
  { key: 'birthdays', type: 'birthday', name: 'Birthdays', hint: 'People in your groups' },
  { key: 'f1', type: 'f1', name: 'F1 race weekends', hint: 'Optional: Friday practice to race day' },
];

/** Easter Sunday (Western), by the anonymous Gregorian algorithm. */
export function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymdOf(year, month, day);
}

/** The nth given weekday of a month (dow 0 = Sunday). */
export function nthWeekday(year, month, dow, n) {
  const first = dowOf(ymdOf(year, month, 1));
  const day = 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
  return ymdOf(year, month, day);
}

export function specialDays(year) {
  const easter = easterSunday(year);
  return [
    { date: addDays(easter, -21), label: 'Mothering Sunday' },
    { date: easter, label: 'Easter Sunday' },
    { date: nthWeekday(year, 6, 0, 3), label: 'Father\'s Day' },
    { date: ymdOf(year, 12, 25), label: 'Christmas Day' },
    { date: ymdOf(year, 12, 26), label: 'Boxing Day' },
    { date: ymdOf(year, 12, 31), label: 'New Year\'s Eve' },
  ];
}

const DIVISION_NAMES = { 'england-and-wales': 'England and Wales', scotland: 'Scotland', 'northern-ireland': 'Northern Ireland' };

/**
 * GOV.UK bank-holidays.json -> [{ d, t, v: [division keys], n? }], one row per date and title.
 * n is 'Substitute day' when the holiday is moved to a weekday (Boxing Day on a Monday).
 */
export function parseBankHolidays(json) {
  const rows = new Map();
  for (const [division, body] of Object.entries(json || {})) {
    if (!DIVISION_NAMES[division]) continue;
    for (const ev of (body && body.events) || []) {
      if (!ev || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date) || !ev.title) continue;
      const key = `${ev.date}|${ev.title}`;
      if (!rows.has(key)) {
        const row = { d: ev.date, t: String(ev.title).slice(0, 80), v: [] };
        if (/substitute/i.test(String(ev.notes || ''))) row.n = 'Substitute day';
        rows.set(key, row);
      }
      rows.get(key).v.push(division);
    }
  }
  return [...rows.values()].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
}

// Holidays on a fixed date: on any other date, the row is the substitute weekday.
// (Saved rows from before notes were kept have no `n`, so this tells them apart too.)
const FIXED = { 'new year\'s day': '01-01', '2nd january': '01-02', 'st patrick\'s day': '03-17', 'st andrew\'s day': '11-30', 'christmas day': '12-25', 'boxing day': '12-26' };
const plainTitle = (t) => String(t || '').toLowerCase().replace(/[\u2018\u2019]/g, '\'').trim();
/** Is this bank holiday row a substitute day (the holiday itself fell on a weekend)? */
export function isSubstitute(row) {
  if (!row) return false;
  if (row.n) return true;
  const fixed = FIXED[plainTitle(row.t)];
  return !!fixed && !!row.d && row.d.slice(5) !== fixed;
}

export function bankHolidayLabel(row) {
  const v = row.v || [];
  const where = v.length >= 3 ? 'all of the UK' : v.map((x) => DIVISION_NAMES[x] || x).join(' and ');
  return `Bank holiday: ${row.t}${isSubstitute(row) ? ', substitute day' : ''} (${where})`;
}

/** Shorter names for the bars on the smallest phones. */
const SHORT = {
  'boxing day': 'Boxing', 'christmas day': 'Xmas Day', 'father\'s day': 'Father\'s', 'mothering sunday': 'Mother\'s Day', 'new year\'s eve': 'NYE',
  'new year\'s day': 'New Year', 'easter sunday': 'Easter', 'easter monday': 'Easter Mon', 'good friday': 'Good Fri', 'early may bank holiday': 'May BH',
  'spring bank holiday': 'Spring BH', 'summer bank holiday': 'Summer BH', 'st andrew\'s day': 'St Andrew', 'st patrick\'s day': 'St Patrick',
  'bank holiday': 'Bank hol', '2nd january': '2 Jan',
};
export const shortName = (name) => SHORT[plainTitle(name)] || (/^battle of the boyne/i.test(name || '') ? 'Boyne' : null);

/** Jolpica / Ergast season JSON -> [{ n, s, e, c }] (name, first day, race day, circuit). */
export function parseF1(json) {
  const races = (((json || {}).MRData || {}).RaceTable || {}).Races || [];
  const out = [];
  for (const r of races) {
    if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) continue;
    const sessions = [r.FirstPractice, r.SecondPractice, r.ThirdPractice, r.Sprint, r.SprintQualifying, r.Qualifying]
      .map((x) => x && x.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ''));
    let start = sessions.length ? sessions.sort()[0] : addDays(r.date, -2);
    if (start > r.date || start < addDays(r.date, -4)) start = addDays(r.date, -2);
    out.push({ n: String(r.raceName || 'Grand Prix').slice(0, 60), s: start, e: r.date, c: String((r.Circuit && r.Circuit.circuitName) || '').slice(0, 60) });
  }
  return out.sort((a, b) => (a.e < b.e ? -1 : 1));
}

/** A birthday's date in a given year (29 February falls back to the 28th). */
export function birthdayIn(year, birthday) {
  const day = Math.min(birthday.d, daysInMonth(year, birthday.m));
  return ymdOf(year, birthday.m, day);
}

/**
 * Builds the markers for every date in range.
 * toggles: { f1, bankHolidays, special, birthdays }
 * Returns { 'YYYY-MM-DD': [{ type, label }] }
 */
export function buildMarks({ from, to, f1 = [], bank = [], members = [], toggles = {} }) {
  const marks = {};
  // `bar` is the short name shown across the days in the month view (one bar for a whole F1 weekend).
  // `short` is used where even that won't fit (the smallest phones).
  const add = (date, type, label, bar = label, short = shortName(bar)) => {
    if (date < from || date > to) return;
    const mark = { type, label, bar };
    if (short && short !== bar) mark.short = short;
    (marks[date] = marks[date] || []).push(mark);
  };
  const years = [];
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) years.push(y);

  if (toggles.f1 !== false) {
    for (const race of f1) {
      if (!race || race.e < from || race.s > to) continue;
      const bar = `F1 ${race.n.replace(/Grand Prix/i, 'GP')}`;
      for (const day of rangeOf(race.s, race.e)) add(day, 'f1', day === race.e ? `F1: ${race.n} (race day)` : `F1: ${race.n} weekend`, bar, 'F1');
    }
  }
  if (toggles.bankHolidays !== false) {
    // A substitute day (Boxing Day moved to Monday) is shown as "Bank holiday", so the name isn't on two days.
    for (const row of bank) if (row && row.d) add(row.d, 'bank', bankHolidayLabel(row), isSubstitute(row) ? 'Bank holiday' : String(row.t || 'Bank holiday'));
  }
  if (toggles.special !== false) {
    for (const y of years) for (const s of specialDays(y)) add(s.date, 'special', s.label);
  }
  if (toggles.birthdays !== false) {
    for (const m of members) {
      if (!m.birthday || !m.birthday.d || !m.birthday.m) continue;
      const first = String(m.displayName || '').trim().split(/\s+/)[0];
      for (const y of years) add(birthdayIn(y, m.birthday), 'birthday', `${m.displayName}'s birthday`, `${m.displayName}'s birthday`, first ? `${first}'s` : null);
    }
  }
  return marks;
}
