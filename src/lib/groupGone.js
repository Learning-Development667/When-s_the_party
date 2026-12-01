// A group that has gone from this phone because of something I did on my other device
// (beta round 5): deleted it, or left it. Said plainly, not as "ask a friend for the invite link".

/**
 * The words for a group that has gone. why: 'deleted-mine' (I deleted it), 'left' (I left it),
 * 'deleted' (its owner deleted it), or '' (an admin removed me, or not sure which).
 * Returns { toast, title, body }.
 */
export function goneWording(why, name) {
  const n = name || 'This group';
  if (why === 'deleted-mine') {
    return {
      toast: `${n} has been deleted.`,
      title: `${n} has been deleted`,
      body: 'You deleted it, so it has gone for everyone, along with its dates and parties.',
    };
  }
  if (why === 'left') {
    return {
      toast: `You left ${n} on another device.`,
      title: `You left ${n}`,
      body: 'You left this group on another device. To come back, ask someone in it for the invite link.',
    };
  }
  if (why === 'deleted') {
    return {
      toast: `${n} was deleted by its owner.`,
      title: `${n} was deleted`,
      body: 'Its owner deleted the group, so it has gone for everyone, along with its dates and parties.',
    };
  }
  return {
    toast: `You're no longer in ${n}.`,
    title: `You're no longer in ${n}`,
    body: 'An admin removed you, or the group was deleted. If that\'s a mistake, ask them for a new invite link.',
  };
}

/**
 * A group taken off my list: did I leave it on another device? Only if it was open and fine on
 * this phone (not already gone, removed or deleted), this phone didn't do it, and it hasn't just
 * refused me (that is looked into separately, as it could be an admin removing me).
 */
export function leftElsewhere({ status, refused, leavingHere }) {
  return status === 'ok' && !refused && !leavingHere;
}

/** How long a deletion is left to the device that started it before another one finishes it. */
export const RESUME_AFTER_MS = 90 * 1000;

/**
 * My group is being deleted, and not by this phone (or by this phone before the app closed).
 * Returns how many milliseconds to wait before finishing the job here: 0 when it started long
 * enough ago (or when isn't known) to have stopped part way. Waiting stops two devices clearing
 * out the same group at once, which made deleting an account fail (beta round 5).
 */
export function resumeDeleteIn(startedAt, now = Date.now()) {
  if (!startedAt || typeof startedAt !== 'number') return 0;
  const age = now - startedAt;
  if (age < 0) return RESUME_AFTER_MS; // the phones' clocks disagree: give it the full time
  return age >= RESUME_AFTER_MS ? 0 : RESUME_AFTER_MS - age;
}
