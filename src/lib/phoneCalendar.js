// Sorting the phone calendar's events for the import sheet and the "What's on"
// check in My dates. Event titles only ever live in memory on the person's own
// phone: nothing here is saved or uploaded.
import { busyDaysFromSpans, daysFound, statusesFromImport } from './icsImport.js';
import { fmtTime, toYmd } from './dates.js';
import { reimportPlan } from './reimport.js';

/** Calendars that are usually reminders or other people's dates, so start switched off. */
export const OFF_BY_DEFAULT = new Set(['birthdays', 'holidays', 'subscribed']);

export function defaultCalendarChoice(calendars) {
  const on = {};
  for (const c of calendars || []) on[c.id] = !OFF_BY_DEFAULT.has(c.kind);
  return on;
}

/**
 * The switches the import sheet starts with: what this person chose last time on this phone
 * (beta round 4), or the defaults for calendars and kinds they haven't chosen for yet.
 * saved: { on: { calendarId: boolean }, use: { kind: boolean } } or null.
 */
export function startingChoice(calendars, saved) {
  const on = defaultCalendarChoice(calendars);
  const was = (saved && saved.on) || {};
  for (const id of Object.keys(on)) if (typeof was[id] === 'boolean') on[id] = was[id];
  const use = { ...IMPORT_KINDS };
  const used = (saved && saved.use) || {};
  for (const k of Object.keys(use)) if (typeof used[k] === 'boolean') use[k] = used[k];
  return { on, use };
}

/** The kinds of event the import sheet can switch on and off, all on to start with. */
export const IMPORT_KINDS = { allDay: true, allDayFree: true, evening: true, late: true, afternoon: true, daytime: true };

/** Only the events in calendars that are switched on (unknown calendars count as on). */
export const spansInCalendars = (spans, on) => (spans || []).filter((s) => !s.calId || on[s.calId] !== false);

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** "All day", "10am to 11.30am", or just "9am" for a reminder (no length). */
export function timeLabel(span) {
  if (span.allDay) return span.free ? 'All day, shown as free' : 'All day';
  const start = fmtTime(hhmm(span.start));
  const end = fmtTime(hhmm(span.end));
  return +span.start === +span.end || start === end ? start : `${start} to ${end}`;
}

/**
 * Which events fall on which day, using the same rules as the import itself
 * (so a late night out doesn't also show on the next morning).
 * Returns { 'YYYY-MM-DD': [{ title, time, calId, allDay, free }] }, each day sorted by start.
 */
export function eventsByDay(spans, { from, to }) {
  const out = {};
  const sorted = [...(spans || [])].sort((a, b) => a.start - b.start);
  for (const span of sorted) {
    const found = busyDaysFromSpans([span], { from, to });
    let days = [...found.allDay, ...found.evening, ...found.late, ...found.afternoon, ...found.daytime, ...found.allDayFree];
    // A reminder (no length) doesn't take the day, but still shows in What's on.
    if (!days.length && !span.allDay && span.start instanceof Date && span.end instanceof Date && +span.start === +span.end) {
      const d = toYmd(span.start);
      if (d >= from && d <= to) days = [d];
    }
    for (const day of days) {
      (out[day] = out[day] || []).push({ title: span.title || 'Busy', time: timeLabel(span), calId: span.calId || '', allDay: !!span.allDay, free: !!span.free });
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

/**
 * Everything the import sheet shows, worked out on the phone from the events in memory:
 *   days:    the chosen calendars' days, sorted by kind (busyDaysFromSpans);
 *   found:   their statuses with the chosen kinds of event;
 *   plan:    what importing would add, change and offer to clear (reimportPlan), with
 *            "nothing on now" judged on every event, not just the ones switched on;
 *   whatsOn: each day's events, for "Check the days";
 *   total:   how many days have something on.
 */
export function importPicture({ spans, on, use, av, record, from, to }) {
  const chosen = spansInCalendars(spans, on);
  const days = busyDaysFromSpans(chosen, { from, to });
  const found = statusesFromImport(days, use);
  // Every event the phone has, before any switches (beta round 4): a day is only "nothing on
  // now" if no calendar has anything on it, so it's never offered for clearing just because
  // its calendar or kind of event is switched off. A reminder kept is better than a trip wiped.
  const everything = statusesFromImport(busyDaysFromSpans(spans, { from, to }));
  const plan = reimportPlan(av, record, found, { from, to, everything });
  return { days, found, everything, plan, whatsOn: eventsByDay(chosen, { from, to }), total: daysFound(days) };
}
