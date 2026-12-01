// Writes and reads on a weak or missing signal.
//
// Firestore keeps a write on the phone and sends it once the signal is back, but its
// promise only finishes when the server has said yes. Waiting on it would leave a button
// greyed out for as long as the signal stays bad, with no word to say why. settle() waits
// a few seconds, then says 'queued' so the screen can move on and say what happened.
//
// Reads can't be queued: the answer is needed now. inTime() gives up on a slow one and
// says so in plain words, so the person can try again rather than wait for ever.

/** Waits for a write, but not for ever: 'saved' once the server has it, 'queued' if it's still on this phone. */
export function settle(promise, ms = 3500) {
  let timer;
  // Known to be offline: it can't reach the server in time, so there's no point waiting.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) ms = 0;
  const quiet = promise.then(() => 'saved');
  // A write that fails after we've stopped waiting is Firestore's to roll back; don't let it shout.
  quiet.catch(() => {});
  const wait = new Promise((resolve) => { timer = setTimeout(() => resolve('queued'), ms); });
  return Promise.race([quiet, wait]).finally(() => clearTimeout(timer));
}

export const SLOW_TEXT = 'This is taking a while. Check your signal and try again.';

/** The same promise, unless it takes longer than `ms`: then it fails with a plain message. */
export function inTime(promise, ms, message = SLOW_TEXT) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error(message);
      e.userMessage = message;
      e.code = 'gt/slow';
      reject(e);
    }, ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** What to say after a write: the usual words, or the "only on this phone so far" ones when it's still queued. */
export const savedText = (saved, online, offline) => (saved === 'queued' ? offline : online);

// The "only on this phone so far" words, kept together so they read the same everywhere.
export const QUEUED = {
  party: 'Saved on this phone. Your group will see it when you\'re back online.',
  confirm: 'Saved on this phone. Your group will hear it\'s on when you\'re back online.',
  create: 'Created on this phone. It will finish setting up when your connection is back.',
  join: 'You\'ve joined on this phone. The group will open properly when you\'re back online.',
  invite: 'Saved on this phone. The invite will send when you\'re back online.',
  done: 'Done on this phone. It will finish when you\'re back online.',
};
