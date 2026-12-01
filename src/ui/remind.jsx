// "Remind them": a friendly nudge, sent by the person themselves (share sheet or WhatsApp),
// to the people in a group who haven't added their dates yet. No server, nothing paid.
import { Icon } from './icons.jsx';
import { haptic } from '../lib/util.js';
import { remindMessage, remindWho, shortNames } from '../lib/remindText.js';
import { publicOrigin } from '../native.js';

// The words live in lib/remindText.js (tested there); these stay here for older imports.
export { namesList, remindMessage } from '../lib/remindText.js';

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
 * Hidden when there's nobody to remind but me. By default it asks for dates (for `month`
 * when that's all they're missing); message (first names -> text) and what ("haven't
 * replied") make it about something else, a party. label replaces the button's words.
 */
export function RemindLink({ ids, members, me, calId, group, class: cls = 'link-btn', long = false, message = null, what = 'haven\'t added dates', tail = ' to add dates', month = '', label: fixed = '' }) {
  const others = (ids || []).filter((id) => id !== me);
  if (!others.length || !calId) return null;
  const names = others.map((id) => (members.find((m) => m.uid === id) || {}).displayName).filter(Boolean);
  // Full names in: the wording keeps to first names unless two are the same (beta round 5).
  const text = message ? message(names) : remindMessage({ names, group, url: groupUrl(calId), month });
  // It always says who it chases: "Remind Mia", "Remind Mia and Ravi", "Remind the 5" (beta round 3).
  const label = fixed || `Remind ${names.length ? remindWho(names) : 'them'}${long ? tail : ''}`;
  const spoken = names.length > 2 ? `: ${shortNames(names).join(', ')} ${what}` : '';
  return (
    <button type="button" class={cls} onClick={() => sendReminder(text)}
      aria-label={`${label}${spoken}. Opens sharing`}>
      <Icon name="bell" size={15} /> {label}
    </button>
  );
}
