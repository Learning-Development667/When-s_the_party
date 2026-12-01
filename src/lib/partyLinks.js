// Links, messages and calendar entries for a party. Pure, covered by unit tests.
// Parties are UK events: times are UK times, written so a phone abroad files them right.
import { addDays, fmtDay, fmtLong, fmtTime, londonMoment } from './dates.js';
import { firstName, looksLikeInviteToken } from './links.js';
import { shortNames } from './remindText.js';

export const PARTY_HOURS = 3;
const pad = (n) => String(n).padStart(2, '0');
const utcStamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;

/**
 * The party's own page, with hints (?p=title&g=group&by=sharer's first name) so the sign
 * in page can say what it is. A shared link also carries the group's invite code (?j=), the
 * same one as the group's own invite link, so someone not in the group yet can join on the
 * way to the party. Calendar entries leave it out.
 */
export function partyUrl(origin, calId, partyId, { title = '', group = '', by = '', join = '' } = {}) {
  const q = new URLSearchParams();
  if (title) q.set('p', String(title).slice(0, 80));
  if (group) q.set('g', String(group).slice(0, 60));
  if (by) q.set('by', firstName(by).slice(0, 30));
  if (looksLikeInviteToken(join)) q.set('j', join);
  const s = q.toString();
  return `${origin}/c/${calId}/party/${partyId}${s ? `?${s}` : ''}`;
}

/** Start and end as moments, or null for an all-day party. */
export function partyTimes(party, hours = PARTY_HOURS) {
  if (!party.time) return null;
  const start = londonMoment(party.date, party.time);
  return { start, end: new Date(start.getTime() + hours * 3600000) };
}

const notesFor = (party, calName, url) => [party.details, calName ? `Planned with ${calName} on The Get Together.` : '', url].filter(Boolean).join('\n\n');

/** A ready-filled Google Calendar event, on UK time. Works on any phone or computer. */
export function googleCalendarUrl(party, calName, url) {
  const t = partyTimes(party);
  const dates = t ? `${utcStamp(t.start)}/${utcStamp(t.end)}` : `${party.date.replace(/-/g, '')}/${addDays(party.date, 1).replace(/-/g, '')}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: party.title, dates, ctz: 'Europe/London', details: notesFor(party, calName, url), location: party.place || '' });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** What the store apps hand to the phone's own New Event screen. */
export function phoneEvent(party, calName, url) {
  const t = partyTimes(party);
  const base = { title: party.title, location: party.place || '', notes: notesFor(party, calName, url), url };
  return t
    ? { ...base, allDay: false, start: t.start.getTime(), end: t.end.getTime(), timeZone: 'Europe/London' }
    : { ...base, allDay: true, day: party.date };
}

/**
 * The WhatsApp message for a party: one link for everyone. When the link carries the group's
 * invite (joins: true), people not in the group yet join on the way to the party. A separate
 * invite link (joinUrl) is only for a link without one. A party still up for a vote says so,
 * and when voting closes (deadline, a UK date), so the organiser can share it before it's on.
 */
export function partyShareText(party, url, { joinUrl = '', group = '', joins = false, deadline = '' } = {}) {
  const when = `${fmtLong(party.date)}${party.time ? ` at ${fmtTime(party.time)}` : ''}`;
  const voting = party.status === 'proposed';
  const lines = [voting ? `\u{1F5F3}\u{FE0F} Up for a vote: ${party.title}` : `\u{1F389} It's on! ${party.title}`, when];
  if (party.place) lines.push(party.place);
  lines.push('', voting
    ? `${deadline ? `Vote by ${fmtDay(deadline, { weekday: 'long', month: 'long' })}` : 'Can you make it? Vote here'}: ${url}`
    : `Details and RSVP: ${url}`);
  if (joins) lines.push(`Not in ${group || 'the group'} yet? The same link lets you join first.`);
  else if (joinUrl) lines.push(`Not in ${group || 'the group'} yet? Join here first: ${joinUrl}`);
  return lines.join('\n');
}

/**
 * The nudge to the people who haven't replied to a party, sent by the person themselves
 * (share sheet or WhatsApp). names: their names (up to 3 are named, by first name, or in full
 * where two share a first name).
 */
export function partyRemindText(party, url, { names = [], deadline = '' } = {}) {
  const n = shortNames(names);
  const who = n.length && n.length <= 3 ? (n.length === 1 ? n[0] : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`) : '';
  const day = fmtDay(party.date, { weekday: 'long', month: 'long' });
  if (party.status === 'confirmed') {
    return `${who ? `${who}, are` : 'Are'} you coming to ${party.title} on ${day}? It's on! Reply here: ${url}`;
  }
  const by = deadline ? `Vote by ${fmtDay(deadline, { weekday: 'long', month: 'long' })}` : 'Vote here';
  return `${who ? `${who}, can` : 'Can'} you make ${party.title} on ${day}? ${by}: ${url}`;
}
