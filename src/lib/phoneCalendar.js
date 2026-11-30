// Sorting the phone calendar's events for the import sheet and the "What's on"
// check in My dates. Event titles only ever live in memory on the person's own
// phone: nothing here is saved or uploaded.
import { busyDaysFromSpans } from './icsImport.js';
import { fmtTime, toYmd } from './dates.js';

/** Calendars that are usually reminders or other people's dates, so start switched off. */
export const OFF_BY_DEFAULT = new Set(['birthdays', 'holidays', 'subscribed']);

export function defaultCalendarChoice(calendars) {
  const on = {};
  for (const c of calendars || []) on[c.id] = !OFF_BY_DEFAULT.has(c.kind);
  return on;
}

/** Only the events in calendars that are switched on (unknown calendars count as on). */
export const spansInCalendars = (spans, on) => (spans || []).filter((s) => !s.calId || on[s.calId] !== false);

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** "All day", or "10am to 11.30am". */
export function timeLabel(span) {
  if (span.allDay) return 'All day';
  return `${fmtTime(hhmm(span.start))} to ${fmtTime(hhmm(span.end))}`;
}

/**
 * Which events fall on which day, using the same rules as the import itself
 * (so a late night out doesn't also show on the next morning).
 * Returns { 'YYYY-MM-DD': [{ title, time, calId, allDay }] }, each day sorted by start.
 */
export function eventsByDay(spans, { from, to }) {
  const out = {};
  const sorted = [...(spans || [])].sort((a, b) => a.start - b.start);
  for (const span of sorted) {
    const found = busyDaysFromSpans([span], { from, to });
    let days = [...found.allDay, ...found.evening, ...(found.afternoon || []), ...found.daytime];
    // A reminder (no length) doesn't take the day, but still shows in What's on.
    if (!days.length && !span.allDay && span.start instanceof Date && span.end instanceof Date && +span.start === +span.end) {
      const d = toYmd(span.start);
      if (d >= from && d <= to) days = [d];
    }
    for (const day of days) {
      (out[day] = out[day] || []).push({ title: span.title || 'Busy', time: timeLabel(span), calId: span.calId || '', allDay: !!span.allDay });
    }
  }
  return out;
}

/** How many events each calendar has, for the calendar list. */
export function countByCalendar(spans) {
  const n = {};
  for (const s of spans || []) n[s.calId || ''] = (n[s.calId || ''] || 0) + 1;
  return n;
}
