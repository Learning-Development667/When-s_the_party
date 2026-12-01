// Builds an .ics calendar file for a confirmed party. Pure, covered by unit tests.
import { addDays, londonMoment } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');
// Backslash first, then the characters the format treats as special.
const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 bytes must be folded. */
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let current = '';
  for (const ch of line) {
    const limit = out.length === 0 ? 75 : 74;
    if (enc.encode(current + ch).length > limit) { out.push(current); current = ch; } else current += ch;
  }
  out.push(current);
  return out.join('\r\n ');
}

const dateOnly = (ymd) => ymd.replace(/-/g, '');

const utc = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

export function buildIcs({ id, title, date, time, place, details, url, calendarName, durationHours = 3, now = new Date() }) {
  const stamp = utc(now);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mark 1 Apps//The Get Together//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${id}@the-get-together`, `DTSTAMP:${stamp}`,
  ];
  if (time) {
    // Parties are UK events: 7pm is 7pm UK time, written as universal time so a phone
    // abroad files it at the right hour (6pm in Lisbon is still 7pm in London).
    const start = londonMoment(date, time);
    const end = new Date(start.getTime() + durationHours * 3600000);
    lines.push(`DTSTART:${utc(start)}`);
    lines.push(`DTEND:${utc(end)}`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${dateOnly(date)}`);
    lines.push(`DTEND;VALUE=DATE:${dateOnly(addDays(date, 1))}`);
  }
  lines.push(`SUMMARY:${esc(title)}`);
  if (place) lines.push(`LOCATION:${esc(place)}`);
  const description = [details, calendarName ? `Planned with ${calendarName} on The Get Together.` : '', url].filter(Boolean).join('\n\n');
  if (description) lines.push(`DESCRIPTION:${esc(description)}`);
  if (url) lines.push(`URL:${url}`);
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:-P1D', 'END:VALARM');
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export const icsFileName = (title) => `${(title || 'party').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'party'}.ics`;
