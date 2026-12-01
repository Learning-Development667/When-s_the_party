// Date helpers. Dates are plain "YYYY-MM-DD" strings in the user's local time,
// so there are no time zone surprises. Weeks start on Monday (UK).

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAYS_SHORT = DAYS.map((d) => d.slice(0, 3));
/** Monday-first order of day-of-week indexes. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const pad = (n) => String(n).padStart(2, '0');

export const ymdOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const toYmd = (date) => ymdOf(date.getFullYear(), date.getMonth() + 1, date.getDate());
export const todayYmd = () => toYmd(new Date());

export function parts(ymd) {
  return { y: +ymd.slice(0, 4), m: +ymd.slice(5, 7), d: +ymd.slice(8, 10) };
}
export function toDate(ymd) {
  const { y, m, d } = parts(ymd);
  return new Date(y, m - 1, d, 12, 0, 0);
}
export function addDays(ymd, n) {
  const dt = toDate(ymd);
  dt.setDate(dt.getDate() + n);
  return toYmd(dt);
}
/** 0 = Sunday ... 6 = Saturday */
export function dowOf(ymd) {
  const { y, m, d } = parts(ymd);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function daysBetween(a, b) {
  const pa = parts(a); const pb = parts(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}
export const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
export const isWeekend = (ymd) => { const w = dowOf(ymd); return w === 0 || w === 6; };
export const isValidYmd = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toYmd(toDate(s)) === s;

/** Every date from a to b inclusive (either order). */
export function rangeOf(a, b) {
  let from = a <= b ? a : b;
  const to = a <= b ? b : a;
  const out = [];
  while (from <= to && out.length < 800) { out.push(from); from = addDays(from, 1); }
  return out;
}

/**
 * A rolling run of months starting with the month that contains `from`.
 * Each month has `cells`: leading blanks (null) then every date string.
 */
export function rollingMonths(from = todayYmd(), count = 12) {
  const start = parts(from);
  const out = [];
  for (let i = 0; i < count; i++) {
    const idx = start.m - 1 + i;
    const y = start.y + Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    const total = daysInMonth(y, m);
    const lead = (dowOf(ymdOf(y, m, 1)) + 6) % 7; // Monday first
    const cells = Array(lead).fill(null);
    const days = [];
    for (let d = 1; d <= total; d++) { const s = ymdOf(y, m, d); cells.push(s); days.push(s); }
    out.push({ key: `${y}-${pad(m)}`, y, m, name: MONTHS[m - 1], cells, days });
  }
  return out;
}

export function fmtDay(ymd, { weekday = 'short', month = 'short', year = false } = {}) {
  const { y, m, d } = parts(ymd);
  const w = dowOf(ymd);
  const wd = weekday === 'long' ? DAYS[w] : weekday === 'short' ? DAYS_SHORT[w] : '';
  const mo = month === 'long' ? MONTHS[m - 1] : MONTHS_SHORT[m - 1];
  return `${wd ? wd + ' ' : ''}${d} ${mo}${year ? ' ' + y : ''}`;
}
export const fmtLong = (ymd) => fmtDay(ymd, { weekday: 'long', month: 'long', year: true });
export const fmtMonthKey = (key) => `${MONTHS[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}`;

export function fmtTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}.${pad(m)}${suffix}` : `${h12}${suffix}`;
}

/** "in 3 days", "tomorrow", "today" */
export function relativeDay(ymd, from = todayYmd()) {
  const n = daysBetween(from, ymd);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  // Non-breaking spaces, so "in 3 days" never splits across two lines.
  if (n > 1) return `in\u00a0${n}\u00a0days`;
  return `${-n}\u00a0days\u00a0ago`;
}

export function countdownParts(targetMs, nowMs = Date.now()) {
  let s = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(s / 86400); s -= days * 86400;
  const hours = Math.floor(s / 3600); s -= hours * 3600;
  const minutes = Math.floor(s / 60); s -= minutes * 60;
  return { days, hours, minutes, seconds: s, done: targetMs <= nowMs };
}

/** Local Date for a party's date and optional "HH:MM" time. */
export function partyMoment(date, time) {
  const { y, m, d } = parts(date);
  const [h, min] = time ? time.split(':').map(Number) : [0, 0];
  return new Date(y, m - 1, d, h || 0, min || 0, 0);
}

/** The UK date of a moment, 'YYYY-MM-DD'. Voting deadlines are UK days, wherever the phone is. */
export function londonYmd(date) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

const LONDON_PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
/** How far UK clocks are ahead of universal time at a moment, in minutes (0 in winter, 60 in summer). */
export function londonOffsetMinutes(ms) {
  const p = LONDON_PARTS.formatToParts(new Date(ms));
  const g = (t) => Number(p.find((x) => x.type === t).value);
  const shown = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'));
  return Math.round((shown - Math.floor(ms / 60000) * 60000) / 60000);
}

/**
 * A UK clock time on a UK day, as a moment: parties and voting deadlines are UK
 * events, so a friend whose phone is on New York time counts down to the same instant.
 */
export function londonMoment(ymd, hhmm = '00:00') {
  const [y, m, d] = ymd.split('-').map(Number);
  const [h, min] = String(hhmm || '00:00').split(':').map(Number);
  const wanted = Date.UTC(y, m - 1, d, h || 0, min || 0);
  // Twice, so a time just after the clocks change lands on the right side of it.
  let t = wanted - londonOffsetMinutes(wanted) * 60000;
  t = wanted - londonOffsetMinutes(t) * 60000;
  return new Date(t);
}

/**
 * Today's date in the UK. Parties are UK events, so everything about them (has it happened,
 * is voting open, "closes today", the earliest date the forms allow, which parties Home
 * loads) is judged against this, never the phone's own date. A friend in Sydney at 1am on
 * Sunday (2pm Saturday in the UK) still sees Saturday's party as today.
 */
export const ukTodayYmd = (now = new Date()) => londonYmd(now);

/** When the next UK day starts, in milliseconds (a few seconds after UK midnight). */
export function nextUkMidnightMs(now = Date.now()) {
  return londonMoment(addDays(londonYmd(new Date(now)), 1), '00:00').getTime() + 5000;
}

/** 23:59 on a UK day, as a moment (so a friend abroad sees the same closing day). */
export function londonEndOfDay(ymd) {
  return londonMoment(ymd, '23:59');
}

/** True when this phone's clock doesn't show UK time at that moment (so times say "UK time"). */
export function phoneOffUkTime(ms = Date.now()) {
  return -new Date(ms).getTimezoneOffset() !== londonOffsetMinutes(ms);
}

/**
 * relativeDay for a party, whose "today" is the UK date. Where the phone's own date would
 * give a different word, it says so: "today in the UK" for a friend in New York on Friday
 * evening when the party is on Saturday (beta round 3).
 */
export function ukRelativeDay(ymd, ukToday = ukTodayYmd(), phoneToday = todayYmd()) {
  const word = relativeDay(ymd, ukToday);
  if (ukToday === phoneToday || word === relativeDay(ymd, phoneToday)) return word;
  return /^(today|tomorrow|yesterday)$/.test(word) ? `${word} in the UK` : word;
}

/**
 * A UK time on a UK day, as the phone's own clock shows it: "9pm", or "10.59am Saturday" when
 * it falls on another day there. For "(9pm your time)" next to a UK time.
 */
export function yourTime(ymd, hhmm) {
  const at = londonMoment(ymd, hhmm);
  const time = fmtTime(`${pad(at.getHours())}:${pad(at.getMinutes())}`);
  const day = toYmd(at);
  return day === ymd ? time : `${time} ${DAYS[at.getDay()]}`;
}

/**
 * When voting closes or closed (23:59 UK time on the deadline day), in words. On UK time:
 * "Friday 4 December (today)". Abroad the UK time and the phone's own come too:
 * "Friday 4 December (today in the UK) at 11.59pm UK time, 6.59pm your time".
 */
export function deadlineWords(ymd, { ukToday = ukTodayYmd(), now = Date.now(), withDay = true } = {}) {
  const day = fmtDay(ymd, { weekday: 'long', month: 'long' });
  const rel = withDay ? ` (${ukRelativeDay(ymd, ukToday, toYmd(new Date(now)))})` : '';
  const end = londonEndOfDay(ymd).getTime();
  if (!phoneOffUkTime(end)) return `${day}${rel}`;
  return `${day}${rel} at 11.59pm UK time, ${yourTime(ymd, '23:59')} your time`;
}
