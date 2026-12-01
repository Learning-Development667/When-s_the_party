// Changes that haven't reached the server yet (beta round 3, item 1).
//
// Signing out clears the phone, and with it Firestore's queue of writes still waiting for a
// signal and the dates My dates keeps on the phone until they're sent. Before that happens the
// app checks both, and if anything is still waiting it says so and lets the person choose.
// Pure, so it can be tested.

/** Where My dates keeps changes still to send, on this phone. */
export const pendingDatesKey = (uid) => `gt.pendingDates.${uid}`;

/** Is there anything in My dates' own "still to send" store (gt.pendingDates.<uid>)? raw is the stored text. */
export function datesWaiting(raw) {
  if (!raw) return false;
  let stored;
  try { stored = JSON.parse(raw); } catch { return false; }
  if (!stored || typeof stored !== 'object') return false;
  // Today's shape is { v: 2, diff: { path: value } }. An older copy was the whole calendar.
  if (stored.v === 2) return !!stored.diff && typeof stored.diff === 'object' && Object.keys(stored.diff).length > 0;
  return Object.keys(stored).length > 0;
}

/**
 * Does `promise` (Firestore's waitForPendingWrites) finish within `ms`? true if it does, or if
 * it fails (nothing left to wait for), false if it's still waiting: something is only on this phone.
 */
export function finishesWithin(promise, ms) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(false), ms); });
  const done = Promise.resolve(promise).then(() => true, () => true);
  return Promise.race([done, late]).finally(() => clearTimeout(timer));
}

/** What to show before signing out when something hasn't been sent yet. */
export const UNSENT_DIALOG = {
  title: 'Some changes haven\'t been sent yet',
  body: 'Some of your changes haven\'t reached the server yet, probably because your signal is weak or you\'re offline. If you sign out now they\'ll be lost. Stay signed in until you\'re back online and they\'ll send by themselves.',
  confirmLabel: 'Sign out anyway',
  cancelLabel: 'Stay signed in',
  danger: true,
};
