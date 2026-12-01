// An account deleted on another device (beta round 5).
//
// Deleting an account on the iPad leaves the iPhone signed in: its sign in pass stays valid for
// up to an hour, and the security rules can't tell it has been withdrawn. So when this phone sees
// its profile disappear, it asks Firebase whether the account itself still exists before greeting
// the person as someone new ("Nice to meet you"), saving a profile or sending unsent dates.

/** What Firebase says when the account has been deleted (or switched off) since this phone signed in. */
export const GONE_CODES = ['auth/user-not-found', 'auth/user-token-expired', 'auth/user-disabled'];

export const isAccountGoneError = (err) => !!err && GONE_CODES.includes(err.code);

/**
 * Asks Firebase about the signed in account. `reload` is user.reload() (it fetches the account
 * afresh). Resolves 'gone' when the account has been deleted, 'here' when it still exists, and
 * 'unknown' when it couldn't tell (no signal, or slower than `ms`): then nothing is done.
 */
export async function checkAccount(reload, ms = 6000) {
  let timer;
  try {
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('slow'), { code: 'gt/slow' })), ms); });
    await Promise.race([Promise.resolve().then(reload), late]);
    return 'here';
  } catch (err) {
    return isAccountGoneError(err) ? 'gone' : 'unknown';
  } finally { clearTimeout(timer); }
}

/**
 * The device deleting an account removes the profile a moment before the account itself, so a
 * single check straight away would find the account still there. When the profile has just gone,
 * this asks again over the next 20 seconds (at these times, in ms from the start), and answers
 * 'gone' as soon as it is. Otherwise the last answer ('here' or 'unknown'). stop() true ends it early
 * (the profile came back, or someone else signed in), answering 'here'.
 */
export const RECHECK_AT = [0, 1500, 3000, 5000, 8000, 12000, 20000];
export async function watchAccount(reload, { at = RECHECK_AT, stop = () => false, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), ms } = {}) {
  let answer = 'unknown';
  let waited = 0;
  for (const t of at) {
    if (t > waited) { await sleep(t - waited); waited = t; }
    if (stop()) return 'here';
    answer = await checkAccount(reload, ms);
    if (answer === 'gone') return answer;
  }
  return answer;
}

/**
 * The profile document says there's no profile. What to show while finding out why:
 * 'wait' ("One moment", not "Nice to meet you") when this phone had a profile a moment ago, since
 * that most likely means the account was deleted elsewhere; 'setup' otherwise (a new account,
 * or one whose deletion was interrupted), checked quietly in the background.
 * Only an answer from the server counts: the phone's own copy can't say the profile has gone.
 */
export function missingProfileStep({ had, fromCache }) {
  if (fromCache) return 'setup';
  return had ? 'wait' : 'setup';
}
