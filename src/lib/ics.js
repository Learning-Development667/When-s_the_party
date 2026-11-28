// Builds an .ics calendar file for a confirmed party. Pure, covered by unit tests.
import { addDays, parts } from './dates.js';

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

export function buildIcs({ id, title, date, time, place, details, url, calendarName, durationHours = 3, now = new Date() }) {
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mark 1 Apps//The Get Together//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${id}@the-get-together`, `DTSTAMP:${stamp}`,
  ];
  if (time) {
    // "Floating" local time: 7pm means 7pm wherever the party is.
    const [h, m] = time.split(':').map(Number);
    const p = parts(date);
    const end = new Date(p.y, p.m - 1, p.d, h + durationHours, m);
    lines.push(`DTSTART:${dateOnly(date)}T${pad(h)}${pad(m)}00`);
    lines.push(`DTEND:${end.getFullYear()}${pad(end.getMonth() + 1)}${pad(end.getDate())}T${pad(end.getHours())}${pad(end.getMinutes())}00`);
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
