// Reads a calendar file (.ics) and keeps one thing only: which days have
// something on. Titles, places, people, notes and links are never read into
// the result, so they can't be stored or shown. Runs entirely on the device.
// Pure functions, covered by unit tests.
import { addDays, toYmd } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');
const DAY_CODES = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const EVENING_STARTS = 18; // 6pm
const MORNING_ENDS = 13; // 1pm: anything done by then still leaves the afternoon and evening free
const NIGHT_ENDS = 6;      // an event that only runs into the small hours doesn't take the next day

/** Joins folded lines and splits into { name, params, value }. Only timing fields are kept. */
function readLines(text) {
  const KEEP = new Set(['BEGIN', 'END', 'DTSTART', 'DTEND', 'DURATION', 'RRULE', 'EXDATE', 'STATUS', 'TRANSP']);
  const out = [];
  for (const line of text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')) {
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    const head = line.slice(0, colon);
    const name = head.split(';')[0].toUpperCase();
    // Everything else (SUMMARY, LOCATION, DESCRIPTION, ATTENDEE...) is dropped right here.
    if (!KEEP.has(name)) continue;
    out.push({ name, params: head.toUpperCase(), value: line.slice(colon + 1).trim() });
  }
  return out;
}

/** "20270612" or "20270612T190000" or "...Z" -> { date: Date (local wall time), allDay } */
function readTime(value, params) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value);
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (h === undefined || /VALUE=DATE(?!-)/.test(params)) return { date: new Date(+y, +mo - 1, +d), allDay: true };
  // Times ending in Z are universal time. Anything else is taken as the clock time written.
  const date = z ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi)) : new Date(+y, +mo - 1, +d, +h, +mi);
  return { date, allDay: false };
}

function readDuration(value) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!m) return 0;
  const [, sign, w, d, h, mi] = m;
  const ms = ((+w || 0) * 7 * 24 * 60 + (+d || 0) * 24 * 60 + (+h || 0) * 60 + (+mi || 0)) * 60000;
  return sign === '-' ? 0 : ms;
}

function readRule(value) {
  const rule = {};
  for (const part of value.split(';')) {
    const [k, v] = part.split('=');
    if (k && v) rule[k.toUpperCase()] = v.toUpperCase();
  }
  return rule;
}

/** Every start time of a repeating event that could fall in the window. */
function expand(start, rule, windowEnd, skip) {
  const freq = rule.FREQ;
  const interval = Math.max(1, parseInt(rule.INTERVAL || '1', 10) || 1);
  const count = rule.COUNT ? parseInt(rule.COUNT, 10) : Infinity;
  const until = rule.UNTIL ? readTime(rule.UNTIL, '') : null;
  const stopAt = until ? new Date(until.date.getTime() + (until.allDay ? 86399999 : 0)) : null;
  const byDay = (rule.BYDAY || '').split(',').filter(Boolean).map((d) => {
    const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d);
    return m ? { nth: m[1] ? parseInt(m[1], 10) : 0, dow: DAY_CODES[m[2]] } : null;
  }).filter(Boolean);
  const byMonthDay = (rule.BYMONTHDAY || '').split(',').map((n) => parseInt(n, 10)).filter((n) => n >= 1 && n <= 31);
  const out = [];
  let made = 0;
  const add = (date) => {
    if (date < start) return true;
    if (stopAt && date > stopAt) return false;
    made += 1;
    if (made > count) return false;
    if (!skip.has(toYmd(date))) out.push(date);
    return true;
  };
  const at = (y, m, d) => new Date(y, m, d, start.getHours(), start.getMinutes());

  for (let step = 0; step < 1500; step++) {
    let batch = [];
    if (freq === 'DAILY') {
      batch = [at(start.getFullYear(), start.getMonth(), start.getDate() + step * interval)];
    } else if (freq === 'WEEKLY') {
      const days = byDay.length ? byDay.map((b) => b.dow) : [start.getDay()];
      // Weeks start on Monday, as they do in the UK.
      const monday = start.getDate() - ((start.getDay() + 6) % 7) + step * interval * 7;
      batch = days.map((dow) => at(start.getFullYear(), start.getMonth(), monday + ((dow + 6) % 7))).sort((a, b) => a - b);
    } else if (freq === 'MONTHLY') {
      const y = start.getFullYear(); const m = start.getMonth() + step * interval;
      const last = new Date(y, m + 1, 0).getDate();
      if (byDay.length && byDay[0].nth) {
        for (const b of byDay) {
          const first = new Date(y, m, 1).getDay();
          const day = b.nth > 0
            ? 1 + ((b.dow - first + 7) % 7) + (b.nth - 1) * 7
            : last - ((new Date(y, m, last).getDay() - b.dow + 7) % 7) + (b.nth + 1) * 7;
          if (day >= 1 && day <= last) batch.push(at(y, m, day));
        }
      } else {
        for (const d of (byMonthDay.length ? byMonthDay : [start.getDate()])) if (d <= last) batch.push(at(y, m, d));
      }
      batch.sort((a, b) => a - b);
    } else if (freq === 'YEARLY') {
      const d = at(start.getFullYear() + step * interval, start.getMonth(), start.getDate());
      if (d.getMonth() === start.getMonth()) batch = [d]; // skips 29 February in ordinary years
    } else {
      return [start];
    }
    for (const date of batch) if (!add(date)) return out;
    if (batch.length && batch[0] > windowEnd) return out;
  }
  return out;
}

/**
 * Sorts busy spans into days. Used by the calendar file reader and by the
 * store apps, which read spans straight from the phone's calendar.
 *   spans: [{ start: Date, end: Date, allDay: boolean }]
 *   (free: true on an all-day event the calendar shows as free; see below)
 * Returns { allDay, evening, late, afternoon, daytime, allDayFree, events } (lists of days).
 * daytime means a morning thing (done by 1pm); afternoon means done by 6pm. A day running
 * past 6pm is evening, or late when nothing on it starts before 1pm (a late shift, the first
 * night of a night shift, a night out), which leaves the morning free (beta round 4). 1pm is
 * the same line as everywhere else: a morning thing is done by 1pm, a daytime party starts before it.
 * A day appears in one of those lists only: all-day beats evening beats late beats afternoon
 * beats daytime. A zero-length event (a reminder) never takes a day.
 * allDayFree lists the days only an all-day event shown as free covers fully (and no busy
 * all-day event does). Calendar apps often make all-day events free, trips included, so the
 * store apps bring them in flagged rather than dropping them (beta round 4). They can also be
 * in evening, late, afternoon or daytime, so switching them off leaves the rest of the day as it was.
 */
export function busyDaysFromSpans(spans, { from, to }) {
  const windowStart = new Date(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8));
  const windowEnd = new Date(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8), 23, 59);
  const kind = {}; // ymd -> 'all' | 'evening' | 'afternoon' | 'daytime'
  const rank = { all: 4, evening: 3, afternoon: 2, daytime: 1 };
  const first = {}; // ymd -> the hour the day's first timed thing starts (0 if it runs on from the day before)
  const freeAll = {}; // ymd -> true: an all-day event shown as free covers it
  const mark = (ymd, k, beginsH) => {
    if (ymd < from || ymd > to) return;
    if (!kind[ymd] || rank[k] > rank[kind[ymd]]) kind[ymd] = k;
    if (beginsH !== undefined && !(first[ymd] <= beginsH)) first[ymd] = beginsH;
  };
  let events = 0;
  for (const span of spans || []) {
    const s = span.start; const end = span.end;
    if (!(s instanceof Date) || !(end instanceof Date) || isNaN(s) || isNaN(end) || end < s) continue;
    if (end < windowStart || s > windowEnd) continue;
    if (!span.allDay && end.getTime() === s.getTime()) continue; // a reminder, not a plan
    if (span.free && !span.allDay) continue; // a timed event shown as free never makes anyone busy
    events += 1;
    if (span.allDay) {
      const days = Math.max(1, Math.round((end - s) / 86400000));
      for (let i = 0; i < Math.min(days, 400); i++) {
        const ymd = addDays(toYmd(s), i);
        if (span.free) { if (ymd >= from && ymd <= to) freeAll[ymd] = true; } else mark(ymd, 'all');
      }
      continue;
    }
    for (let day = toYmd(s), n = 0; n < 400; day = addDays(day, 1), n++) {
      const dayStart = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8));
      if (dayStart >= end && n > 0) break;
      const beginsH = s > dayStart ? s.getHours() + s.getMinutes() / 60 : 0;
      const nextDay = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1);
      const endsH = end < nextDay ? end.getHours() + end.getMinutes() / 60 : 24;
      // Only the tail of a late night: doesn't take the day.
      if (n > 0 && endsH <= NIGHT_ENDS) break;
      if (beginsH === 0 && endsH === 24) mark(day, 'all');
      else mark(day, endsH > EVENING_STARTS ? 'evening' : endsH > MORNING_ENDS ? 'afternoon' : 'daytime', beginsH);
      if (end <= nextDay) break;
    }
  }
  // Running past 6pm, but nothing on before 1pm: the morning is free.
  for (const d of Object.keys(kind)) if (kind[d] === 'evening' && first[d] >= MORNING_ENDS) kind[d] = 'late';
  const list = (k) => Object.keys(kind).filter((d) => kind[d] === k).sort();
  return {
    allDay: list('all'), evening: list('evening'), late: list('late'), afternoon: list('afternoon'), daytime: list('daytime'),
    allDayFree: Object.keys(freeAll).filter((d) => kind[d] !== 'all').sort(), events,
  };
}

/** How many different days have something on, whichever lists they're in. */
export function daysFound(found) {
  if (!found) return 0;
  return new Set(['allDay', 'evening', 'late', 'afternoon', 'daytime', 'allDayFree'].flatMap((k) => found[k] || [])).size;
}

/**
 * Reads a calendar file and returns the days that have something on, between
 * `from` and `to` (YYYY-MM-DD, inclusive). See busyDaysFromSpans for the shape.
 */
export function busyDaysFromIcs(text, { from, to }) {
  const lines = readLines(String(text || ''));
  const windowEnd = new Date(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8), 23, 59);
  const spans = [];
  let ev = null;

  const finish = (e) => {
    if (!e.start || e.cancelled || e.free) return;
    const length = e.end ? Math.max(0, e.end.date - e.start.date) : (e.duration || (e.start.allDay ? 86400000 : 3600000));
    const starts = e.rule ? expand(e.start.date, e.rule, windowEnd, new Set(e.exdates)) : [e.start.date];
    const id = spans.length;
    for (const s of starts) spans.push({ start: s, end: new Date(s.getTime() + length), allDay: e.start.allDay, id });
  };

  for (const { name, params, value } of lines) {
    if (name === 'BEGIN' && value.toUpperCase() === 'VEVENT') ev = { exdates: [] };
    else if (name === 'END' && value.toUpperCase() === 'VEVENT') { if (ev) finish(ev); ev = null; }
    else if (!ev) continue;
    else if (name === 'DTSTART') ev.start = readTime(value, params);
    else if (name === 'DTEND') ev.end = readTime(value, params);
    else if (name === 'DURATION') ev.duration = readDuration(value);
    else if (name === 'RRULE') ev.rule = readRule(value);
    else if (name === 'EXDATE') for (const v of value.split(',')) { const t = readTime(v.trim(), params); if (t) ev.exdates.push(toYmd(t.date)); }
    else if (name === 'STATUS') ev.cancelled = value.toUpperCase() === 'CANCELLED';
    else if (name === 'TRANSP') ev.free = value.toUpperCase() === 'TRANSPARENT';
  }

  const found = busyDaysFromSpans(spans, { from, to });
  // A repeating event counts once, however many times it falls in the window.
  const windowStart = new Date(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8));
  found.events = new Set(spans.filter((s) => !(s.end < windowStart || s.start > windowEnd)).map((s) => s.id)).size;
  return found;
}

/**
 * Turns the lists into statuses: all-day and evening events are Busy, late ones (nothing
 * before 1pm) are AM free, afternoon ones are Maybe (only the evening is left), morning ones
 * leave the afternoon and evening free. An all-day event shown as free makes its days Busy
 * (whatever else is on them) unless allDayFree is switched off.
 */
export function statusesFromImport(found, { allDay = true, allDayFree = true, evening = true, late = true, afternoon = true, daytime = true } = {}) {
  const out = {};
  if (daytime) for (const d of found.daytime) out[d] = 'e';
  if (afternoon) for (const d of found.afternoon || []) out[d] = 'm';
  if (late) for (const d of found.late || []) out[d] = 'a';
  if (evening) for (const d of found.evening) out[d] = 'b';
  if (allDay) for (const d of found.allDay) out[d] = 'b';
  if (allDayFree) for (const d of found.allDayFree || []) out[d] = 'b';
  return out;
}

export const looksLikeIcs = (text) => /BEGIN:VCALENDAR/i.test(String(text || '').slice(0, 2000));
export { pad as _pad };
