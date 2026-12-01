// Telling a brand new account apart from one that has been here before but has no profile.
// That happens when closing an account was interrupted: the data is gone, but Firebase
// wanted a fresh sign in before it would close the sign in itself.

/** Kept by wipeLocalData, so it survives the sign out that ends an interrupted deletion. */
export const FINISH_DELETE_KEY = 'gt.finishDelete';

const NEW_FOR_MS = 10 * 60 * 1000;
const SAME_SIGN_IN_MS = 60 * 1000;

/**
 * True when this sign in isn't the one that created the account: it was created more
 * than 10 minutes ago, or it has signed in again since. metadata is Firebase's
 * user.metadata (creationTime and lastSignInTime are date strings).
 */
export function isReturningAccount(metadata, now = Date.now()) {
  const created = metadata && metadata.creationTime ? Date.parse(metadata.creationTime) : NaN;
  if (Number.isNaN(created)) return false;
  const last = metadata.lastSignInTime ? Date.parse(metadata.lastSignInTime) : NaN;
  if (now - created > NEW_FOR_MS) return true;
  return !Number.isNaN(last) && Math.abs(last - created) > SAME_SIGN_IN_MS;
}

/** Was deleting this account (uid) interrupted on this device? */
export function finishDeletePending(uid, storage = safeStorage()) {
  try { return !!uid && !!storage && storage.getItem(FINISH_DELETE_KEY) === uid; } catch { return false; }
}

export function setFinishDelete(uid, storage = safeStorage()) {
  try { if (storage) { if (uid) storage.setItem(FINISH_DELETE_KEY, uid); else storage.removeItem(FINISH_DELETE_KEY); } } catch { /* private mode */ }
}

/** Kept by wipeLocalData too: set just before the device is cleared after deleting an account, so the sign in page can say goodbye. */
export const DELETED_KEY = 'gt.deleted';

export function markAccountDeleted(storage = safeStorage()) {
  try { if (storage) storage.setItem(DELETED_KEY, '1'); } catch { /* private mode */ }
}

/** True once after an account was deleted on this device (the flag is removed as it is read). */
export function takeAccountDeleted(storage = safeStorage()) {
  try {
    if (!storage || storage.getItem(DELETED_KEY) !== '1') return false;
    storage.removeItem(DELETED_KEY);
    return true;
  } catch { return false; }
}

function safeStorage() {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}
