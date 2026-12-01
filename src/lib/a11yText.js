// Short labels that keep small screens tidy and tell screen readers what sighted people see
// (beta round 3). Pure, covered by tests/unit/a11yText.test.js.
import { firstName } from './links.js';

/**
 * The must-have filter's chip: at most two first names, then "and 2 more", so it always fits
 * a small phone. "Must have: Ada", "Must have: Ada and Ben", "Must have: Ada, Ben and 2 more".
 * Two people with the same first name keep their full names, so the chip isn't "Sam and Sam".
 */
export function mustHaveLabel(names) {
  const list = (names || []).map((n) => String(n || '').trim()).filter(Boolean);
  if (!list.length) return '';
  const firsts = list.map(firstName);
  const shown = list.map((n, i) => (firsts.filter((f) => f === firsts[i]).length > 1 ? n : firsts[i]));
  if (shown.length === 1) return `Must have: ${shown[0]}`;
  if (shown.length === 2) return `Must have: ${shown[0]} and ${shown[1]}`;
  return `Must have: ${shown[0]}, ${shown[1]} and ${shown.length - 2} more`;
}

/** What a screen reader hears for the must-have chip: everyone, in full. */
export function mustHaveSpoken(names) {
  const list = (names || []).map((n) => String(n || '').trim()).filter(Boolean);
  if (list.length < 2) return list.length ? `Must have: ${list[0]}` : '';
  return `Must have: ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** A calendar day's label, starting "Today, " on today, the day sighted people see underlined. */
export const todayLabel = (label, isToday) => (isToday ? `Today, ${label}` : label);

/** A Place that is just a web link (a pasted map link), so it can show as "Open map" instead of a long address. */
export function placeLink(place) {
  const p = String(place || '').trim();
  if (!/^https?:\/\/\S+$/i.test(p)) return null;
  try {
    const u = new URL(p);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.replace(/^www\./, '');
    const map = /map|goo\.gl|what3words|w3w\.co/i.test(host + u.pathname);
    return { href: u.href, host, label: map ? 'Open map' : 'Open link', short: map ? 'Map link' : host };
  } catch { return null; }
}

/** The Place as a party card shows it: a pasted link becomes "Map link" (or its site), never a long web address. */
export function placeShort(place) {
  const link = placeLink(place);
  return link ? link.short : String(place || '').trim();
}
