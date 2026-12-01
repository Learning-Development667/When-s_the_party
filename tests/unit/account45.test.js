// Beta rounds 4 and 5, accounts and devices: an account deleted on another device, deleting an
// account with the app open elsewhere, groups deleted or left on another device, the weekly
// sweep of data left by deleted accounts, and the email sign in page's fallbacks.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { checkAccount, isAccountGoneError, missingProfileStep, watchAccount, GONE_CODES, RECHECK_AT } from '../../src/lib/accountGone.js';
import { goneWording, leftElsewhere, resumeDeleteIn, RESUME_AFTER_MS } from '../../src/lib/groupGone.js';
import { passwordConfirmError, WRONG_PASSWORD_TEXT } from '../../src/lib/accountText.js';
import { emailAuth, HAS_ACCOUNT_TEXT, AUTH_MS } from '../../src/lib/emailAuth.js';
import { SLOW_TEXT } from '../../src/lib/settle.js';
import { missingSignIns, soloGroup, sweepGoneAccounts, tooManyGone } from '../../scripts/jobs/goneAccounts.mjs';

const fail = (code) => Object.assign(new Error(code), { code });
const never = () => new Promise(() => {});

afterEach(() => { vi.useRealTimers(); });

describe('an account deleted on another device (R5-1)', () => {
  it('knows Firebase\'s "this account has gone" answers', () => {
    for (const c of GONE_CODES) expect(isAccountGoneError(fail(c))).toBe(true);
    expect(isAccountGoneError(fail('auth/network-request-failed'))).toBe(false);
    expect(isAccountGoneError(null)).toBe(false);
  });
  it('says gone, here or unknown', async () => {
    expect(await checkAccount(async () => {})).toBe('here');
    expect(await checkAccount(async () => { throw fail('auth/user-not-found'); })).toBe('gone');
    expect(await checkAccount(async () => { throw fail('auth/user-token-expired'); })).toBe('gone');
    expect(await checkAccount(async () => { throw fail('auth/user-disabled'); })).toBe('gone');
    // No signal: never treated as gone, so nobody is signed out by a bad connection.
    expect(await checkAccount(async () => { throw fail('auth/network-request-failed'); })).toBe('unknown');
    expect(await checkAccount(() => { throw fail('auth/internal-error'); })).toBe('unknown');
  });
  it('gives up on a slow answer, as unknown', async () => {
    vi.useFakeTimers();
    const p = checkAccount(never, 6000);
    await vi.advanceTimersByTimeAsync(6001);
    expect(await p).toBe('unknown');
  });
  it('keeps asking for a while, as the other device closes the account just after removing the profile', async () => {
    const slept = [];
    const sleep = async (ms) => { slept.push(ms); };
    let n = 0;
    // Here for the first two checks, then gone.
    const reload = async () => { n += 1; if (n > 2) throw fail('auth/user-token-expired'); };
    expect(await watchAccount(reload, { sleep })).toBe('gone');
    expect(n).toBe(3);
    expect(slept).toEqual([1500, 1500]);
  });
  it('answers here when the account stays, after about 20 seconds of asking', async () => {
    let n = 0;
    expect(await watchAccount(async () => { n += 1; }, { sleep: async () => {} })).toBe('here');
    expect(n).toBe(RECHECK_AT.length);
    expect(RECHECK_AT[RECHECK_AT.length - 1]).toBe(20000);
  });
  it('stops early when the profile comes back', async () => {
    let n = 0;
    let back = false;
    const reload = async () => { n += 1; back = true; };
    expect(await watchAccount(reload, { sleep: async () => {}, stop: () => back })).toBe('here');
    expect(n).toBe(1);
  });
  it('a profile that has just gone shows "One moment" while it checks, never "Nice to meet you" first', () => {
    expect(missingProfileStep({ had: true, fromCache: false })).toBe('wait');
    // A new account (no profile yet) goes straight to the profile screen, checked quietly.
    expect(missingProfileStep({ had: false, fromCache: false })).toBe('setup');
    // The phone's own copy can't say the profile has gone: as before.
    expect(missingProfileStep({ had: true, fromCache: true })).toBe('setup');
  });
});

describe('two devices deleting the same group at once (R5-11)', () => {
  const now = 1_800_000_000_000;
  it('leaves a deletion that has just started to the device doing it', () => {
    expect(resumeDeleteIn(now - 1000, now)).toBe(RESUME_AFTER_MS - 1000);
    expect(resumeDeleteIn(now - 30_000, now)).toBe(RESUME_AFTER_MS - 30_000);
  });
  it('finishes one that stopped part way (or has no start time) straight away', () => {
    expect(resumeDeleteIn(now - RESUME_AFTER_MS, now)).toBe(0);
    expect(resumeDeleteIn(now - 86_400_000, now)).toBe(0);
    expect(resumeDeleteIn(0, now)).toBe(0);
    expect(resumeDeleteIn(undefined, now)).toBe(0);
  });
  it('waits the full time when the phones\' clocks disagree', () => {
    expect(resumeDeleteIn(now + 5000, now)).toBe(RESUME_AFTER_MS);
  });
});

describe('a group deleted or left on another device (R5-21)', () => {
  it('says plainly what happened', () => {
    expect(goneWording('deleted-mine', 'Book club')).toEqual({
      toast: 'Book club has been deleted.',
      title: 'Book club has been deleted',
      body: 'You deleted it, so it has gone for everyone, along with its dates and parties.',
    });
    expect(goneWording('left', 'Book club').toast).toBe('You left Book club on another device.');
    expect(goneWording('left', 'Book club').title).toBe('You left Book club');
    expect(goneWording('deleted', 'Book club').toast).toBe('Book club was deleted by its owner.');
    expect(goneWording('', 'Book club').toast).toBe('You\'re no longer in Book club.');
  });
  it('never sends someone who left or deleted it to "ask a friend"', () => {
    for (const w of ['deleted-mine', 'left']) expect(JSON.stringify(goneWording(w, 'X'))).not.toMatch(/friend/);
  });
  it('no em dashes', () => {
    for (const w of ['deleted-mine', 'left', 'deleted', '']) expect(JSON.stringify(goneWording(w, 'X'))).not.toMatch(/—/);
  });
  it('only takes a list change for "I left it" when the group was fine here and this phone didn\'t do it', () => {
    expect(leftElsewhere({ status: 'ok', refused: false, leavingHere: false })).toBe(true);
    expect(leftElsewhere({ status: 'ok', refused: false, leavingHere: true })).toBe(false); // left on this phone
    expect(leftElsewhere({ status: 'gone', refused: false, leavingHere: false })).toBe(false); // removed or deleted
    expect(leftElsewhere({ status: 'ok', refused: true, leavingHere: false })).toBe(false); // looked into separately
    expect(leftElsewhere({ status: 'loading', refused: false, leavingHere: false })).toBe(false);
  });
});

describe('a wrong password in Delete my account (R4-20)', () => {
  it('is worded for this sheet, not the sign in page', () => {
    for (const c of ['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials']) {
      expect(passwordConfirmError(fail(c))).toBe(WRONG_PASSWORD_TEXT);
    }
    expect(WRONG_PASSWORD_TEXT).not.toMatch(/Forgot password|Create an account/);
    expect(passwordConfirmError(fail('auth/too-many-requests'))).toBe('');
    expect(passwordConfirmError(null)).toBe('');
  });
});

describe('email sign in page (R4-23, R5-24)', () => {
  const calls = [];
  const ok = (name) => async (e, p) => { calls.push([name, e, p]); };
  afterEach(() => { calls.length = 0; });

  it('creates the account as before', async () => {
    expect(await emailAuth('signup', 'a@b.co', 'password1', { signUp: ok('up'), signIn: ok('in') })).toBe('created');
    expect(calls.map((c) => c[0])).toEqual(['up']);
  });
  it('signs in as before', async () => {
    expect(await emailAuth('signin', 'a@b.co', 'password1', { signUp: ok('up'), signIn: ok('in') })).toBe('signed-in');
    expect(calls.map((c) => c[0])).toEqual(['in']);
  });
  it('already has an account: signs them in with what they typed', async () => {
    const signUp = async () => { throw fail('auth/email-already-in-use'); };
    expect(await emailAuth('signup', 'a@b.co', 'password1', { signUp, signIn: ok('in') })).toBe('signed-in');
    expect(calls).toEqual([['in', 'a@b.co', 'password1']]);
  });
  it('already has an account with another password: switch to Sign in, and say so', async () => {
    const signUp = async () => { throw fail('auth/email-already-in-use'); };
    for (const code of ['auth/wrong-password', 'auth/invalid-credential']) {
      const signIn = async () => { throw fail(code); };
      const err = await emailAuth('signup', 'a@b.co', 'x'.repeat(8), { signUp, signIn }).catch((e) => e);
      expect(err.code).toBe('gt/has-account');
      expect(err.userMessage).toBe(HAS_ACCOUNT_TEXT);
    }
  });
  it('other problems come through unchanged', async () => {
    const signUp = async () => { throw fail('auth/email-already-in-use'); };
    const signIn = async () => { throw fail('auth/too-many-requests'); };
    expect((await emailAuth('signup', 'a@b.co', 'p', { signUp, signIn }).catch((e) => e)).code).toBe('auth/too-many-requests');
    const weak = async () => { throw fail('auth/weak-password'); };
    expect((await emailAuth('signup', 'a@b.co', 'p', { signUp: weak, signIn: ok('in') }).catch((e) => e)).code).toBe('auth/weak-password');
    expect(calls).toEqual([]);
  });
  it('gives up after 8 seconds on a dead connection, with the usual words', async () => {
    vi.useFakeTimers();
    for (const mode of ['signup', 'signin']) {
      const p = emailAuth(mode, 'a@b.co', 'password1', { signUp: never, signIn: never }).catch((e) => e);
      await vi.advanceTimersByTimeAsync(AUTH_MS + 1);
      const err = await p;
      expect(err.code).toBe('gt/slow');
      expect(err.userMessage).toBe(SLOW_TEXT);
    }
    expect(AUTH_MS).toBe(8000);
  });
});

/* ---------- The weekly sweep: accounts whose sign in has gone ---------- */

/** Just enough of the Admin SDK's Firestore for the sweep, over a plain { path: data } map. */
function fakeDb(docs) {
  const store = new Map(Object.entries(docs));
  const snap = (path) => ({
    id: path.split('/').pop(), exists: store.has(path), ref: ref(path),
    get: (k) => (store.get(path) || {})[k], data: () => store.get(path),
  });
  const ref = (path) => ({ path, get: async () => snap(path), set: async (d) => { store.set(path, d); } });
  const children = (col) => [...store.keys()].filter((k) => k.startsWith(`${col}/`) && !k.slice(col.length + 1).includes('/'));
  const query = (col) => ({ get: async () => ({ docs: children(col).map(snap) }) });
  return {
    store,
    doc: ref,
    collection: (col) => ({ ...query(col), select: () => query(col) }),
    recursiveDelete: async (r) => { for (const k of [...store.keys()]) if (k === r.path || k.startsWith(`${r.path}/`)) store.delete(k); },
  };
}
const fakeAuth = (alive) => ({ getUsers: async (ids) => ({ notFound: ids.filter((i) => !alive.includes(i.uid)) }) });

describe('weekly sweep of accounts with no sign in (R5-1)', () => {
  it('safety catch: nothing goes if most accounts look gone', () => {
    expect(tooManyGone(1, 1)).toBe(false); // one stray account on a tiny project
    expect(tooManyGone(3, 4)).toBe(false);
    expect(tooManyGone(4, 6)).toBe(true);
    expect(tooManyGone(4, 100)).toBe(false);
  });
  it('a group is "only them" when nobody else is in it', () => {
    expect(soloGroup(['a'], 'a')).toBe(true);
    expect(soloGroup([], 'a')).toBe(true);
    expect(soloGroup(['a', 'b'], 'a')).toBe(false);
  });
  it('asks Firebase 100 at a time', async () => {
    const asked = [];
    const auth = { getUsers: async (ids) => { asked.push(ids.length); return { notFound: ids.filter((i) => i.uid.endsWith('7')) }; } };
    const uids = Array.from({ length: 250 }, (_, i) => `u${i}`);
    const gone = await missingSignIns(auth, uids);
    expect(asked).toEqual([100, 100, 50]);
    expect(gone).toHaveLength(25);
  });
  it('removes the ghost profile, its private data and the group only it was in; keeps everyone else', async () => {
    const db = fakeDb({
      'users/ghost': { calendarIds: ['solo', 'shared', 'friends'] },
      'users/ghost/private/availability': { days: {} },
      'users/ghost/owned/1': { calId: 'solo' },
      'users/ghost/owned/2': { calId: 'shared' },
      'calendars/solo': { ownerId: 'ghost', inviteToken: 'tok-solo-aaaaaaaaaaaaaaa' },
      'calendars/solo/members/ghost': { uid: 'ghost' },
      'calendars/solo/availability/ghost': { days: {} },
      'calendars/shared': { ownerId: 'ghost', inviteToken: 'tok-shared-aaaaaaaaaaaaa' },
      'calendars/shared/members/ghost': { uid: 'ghost' },
      'calendars/shared/members/amy': { uid: 'amy' },
      'calendars/friends': { ownerId: 'amy', inviteToken: 'tok-friends-aaaaaaaaaaaa' },
      'calendars/friends/members/ghost': { uid: 'ghost' },
      'users/amy': { calendarIds: ['shared', 'friends'] },
      'users/ben': { calendarIds: [] },
    });
    const logs = [];
    const out = await sweepGoneAccounts(db, fakeAuth(['amy', 'ben']), { log: (l) => logs.push(l) });
    expect(out).toEqual({ accounts: 1, groups: 1 });
    const left = [...db.store.keys()];
    expect(left.filter((k) => k.startsWith('users/ghost'))).toEqual([]);
    expect(left.filter((k) => k.startsWith('calendars/solo'))).toEqual([]);
    expect(db.store.get('invites/tok-solo-aaaaaaaaaaaaaaa')).toEqual({ calId: 'solo', revoked: true });
    // A group with other people in is left for the rest of the sweep (its members' other data too).
    expect(left).toContain('calendars/shared');
    expect(left).toContain('calendars/friends/members/ghost');
    expect(left).toContain('users/amy');
    expect(left).toContain('users/ben');
    // Only counts are logged, never ids.
    expect(logs.join(' ')).not.toMatch(/ghost|solo|tok-/);
  });
  it('removes nothing when the sign in check fails, or most accounts look gone', async () => {
    const docs = { 'users/a': {}, 'users/b': {}, 'users/c': {}, 'users/d': {}, 'users/e': {} };
    const db1 = fakeDb(docs);
    const broken = { getUsers: async () => { throw fail('app/invalid-credential'); } };
    expect(await sweepGoneAccounts(db1, broken, { log: () => {} })).toEqual({ accounts: 0, groups: 0 });
    expect(db1.store.size).toBe(5);
    const db2 = fakeDb(docs);
    expect(await sweepGoneAccounts(db2, fakeAuth([]), { log: () => {} })).toEqual({ accounts: 0, groups: 0 });
    expect(db2.store.size).toBe(5);
  });
});
