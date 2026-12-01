// "Hide this person" (Apple's rule for apps where people share things, beta round 5).
//
// Anyone can hide someone in a group they're in, from that person's sheet in People. It's a
// private list of account ids on my account (users/{me}/private/hidden), which only I can see:
//  - their photo is never shown to me (their initials instead), in any group;
//  - the words in parties they suggest (title, place and details) are folded away on my
//    screens, with a tap to show them;
//  - they can't send invites to my account any more (the rules refuse them), and any invite of
//    theirs already waiting for me, by account or by email, is left out and tidied away.
// They aren't told. Their name and dates still count in the group, so the group's best dates
// stay right for everyone; to have them taken out, an admin removes them.
// This file has no Firestore in it, so anything can use it (the avatar, tests).
import { signal } from '@preact/signals';

/** The most people one account can hide (the rules allow the same). */
export const HIDDEN_MAX = 200;

/** The ids I've hidden, kept in step with my account by src/store/hidden.js. */
export const hiddenUids = signal([]);

export const isHidden = (uid, list = hiddenUids.value) => !!uid && list.includes(uid);

/** The list with uid added (once, never myself). The oldest go first past the limit. */
export function withHidden(list, uid, me = '') {
  if (!uid || uid === me) return list.slice();
  const next = list.filter((u) => u !== uid && u !== me);
  next.push(uid);
  return next.slice(-HIDDEN_MAX);
}

/** The list without uid. */
export const withoutHidden = (list, uid) => list.filter((u) => u !== uid);

/** Invites waiting for me, without any from someone I've hidden. */
export const notFromHidden = (invites, list = hiddenUids.value) => invites.filter((i) => !isHidden(i.fromUid, list));

/** Did someone I've hidden suggest this party? */
export const hiddenParty = (party, list = hiddenUids.value) => !!party && isHidden(party.createdBy, list);

/** What a party's title shows as: folded away when someone I've hidden suggested it. */
export const HIDDEN_PARTY_TITLE = 'Party from someone you\'ve hidden';
export const partyTitle = (party, list = hiddenUids.value) => (hiddenParty(party, list) ? HIDDEN_PARTY_TITLE : (party && party.title) || '');

/**
 * Who to ask to have someone taken out of a group: its admins, other than me and the person
 * themselves, by name. [] when I'm an admin myself (I can remove them) or there's nobody to ask.
 */
export function adminsToAsk(members, me, about) {
  const mine = members.find((m) => m.uid === me);
  if (mine && mine.role === 'admin') return [];
  return members.filter((m) => m.role === 'admin' && m.uid !== me && m.uid !== about).map((m) => m.displayName || 'An admin');
}

/** "Mia", "Mia or Ravi", "Mia, Ravi or Sam". */
export function orList(names) {
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}
