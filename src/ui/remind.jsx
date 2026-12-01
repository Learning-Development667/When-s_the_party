// "Remind them": a friendly nudge, sent by the person themselves (share sheet or WhatsApp),
// to the people in a group who haven't added their dates yet. No server, nothing paid.
import { Icon } from './icons.jsx';
import { haptic } from '../lib/util.js';
import { firstName } from '../lib/links.js';
import { publicOrigin } from '../native.js';

/** "Fred", "Fred and Gina", "Fred, Gina and Hal", or "everyone" for more. */
export function namesList(names) {
  const n = names.filter(Boolean);
  if (!n.length || n.length > 3) return '';
  if (n.length === 1) return n[0];
  return `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** The message: who it's for (by first name, up to 3), what to do and the group's link. */
export function remindMessage({ names = [], group, url }) {
  const who = namesList(names.map(firstName));
  const ask = `${who ? `${who}, can you` : 'Can you'} add your dates on The Get Together${group ? ` for "${group}"` : ''}?`;
  return `${ask} Then we can find a day everyone can make: ${url}`;
}

export const groupUrl = (calId) => `${publicOrigin()}/c/${calId}`;

/** Opens the phone's share sheet, or WhatsApp where there isn't one. */
export async function sendReminder(text) {
  haptic(8);
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

/**
 * A small "Remind them" link. ids: who hasn't answered; members: [{ uid, displayName }].
 * Hidden when there's nobody to remind but me.
 */
export function RemindLink({ ids, members, me, calId, group, class: cls = 'link-btn', long = false }) {
  const others = (ids || []).filter((id) => id !== me);
  if (!others.length || !calId) return null;
  const names = others.map((id) => (members.find((m) => m.uid === id) || {}).displayName).filter(Boolean);
  const text = remindMessage({ names, group, url: groupUrl(calId) });
  const who = names.length === 1 ? firstName(names[0]) : 'them';
  const label = `Remind ${who}${long ? ' to add dates' : ''}`;
  return (
    <button type="button" class={cls} onClick={() => sendReminder(text)}
      aria-label={`${label}${names.length === 1 ? '' : `: ${others.length} people haven't added dates`}. Opens sharing`}>
      <Icon name="bell" size={15} /> {label}
    </button>
  );
}
