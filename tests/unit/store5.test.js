// Beta round 5, store review items: no error on the store apps' first screen (R5-8), Report
// and Hide (R5-9), no other platform's store named in the iPhone app (R5-10), and no Apple
// sign in in the Android app (R5-14).
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { redirectOutcome } from '../../src/lib/redirectStart.js';
import { appleOffered, appleNotHere, deleteWithoutApple } from '../../src/lib/appleWhere.js';
import { appleDeleteNote, inTheApps } from '../../src/lib/storeWords.js';
import {
  HIDDEN_MAX, HIDDEN_PARTY_TITLE, adminsToAsk, hiddenParty, isHidden, notFromHidden, orList, partyTitle, withHidden, withoutHidden,
} from '../../src/lib/hiddenList.js';
import { reportFields } from '../../src/lib/report.js';

const src = (f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
const argErr = () => Object.assign(new Error('Firebase: Error (auth/argument-error).'), { code: 'auth/argument-error' });

describe('R5-8: the store apps open on the sign in page with no error', () => {
  it('the store apps never ask for a redirect result', async () => {
    const getResult = vi.fn(() => Promise.reject(argErr()));
    await expect(redirectOutcome({ native: true, getResult })).resolves.toBe(null);
    expect(getResult).not.toHaveBeenCalled();
  });
  it('Firebase\'s "no redirect helper" error is ignored when no sign in was on its way', async () => {
    await expect(redirectOutcome({ native: false, getResult: () => Promise.reject(argErr()) })).resolves.toBe(null);
  });
  it('the website still reports a sign in that came back without an answer, or failed', async () => {
    const lost = await redirectOutcome({ native: false, pending: 'google', getResult: async () => null });
    expect(lost.show).toMatchObject({ code: 'gt/redirect-lost', gtProvider: 'google' });
    const failed = await redirectOutcome({ native: false, pending: 'apple', getResult: () => Promise.reject(Object.assign(new Error('x'), { code: 'auth/internal-error' })) });
    expect(failed.handle).toMatchObject({ code: 'auth/internal-error', gtProvider: 'apple' });
    await expect(redirectOutcome({ native: false, pending: 'google', getResult: async () => ({ user: {} }) })).resolves.toBe(null);
    await expect(redirectOutcome({ native: false, pending: 'google', getResult: async () => null, signedIn: () => true })).resolves.toBe(null);
    await expect(redirectOutcome({ native: false, getResult: async () => null })).resolves.toBe(null);
  });
});

describe('R5-8: startSession in the store apps', () => {
  afterEach(() => { vi.resetModules(); vi.doUnmock('../../src/native.js'); });
  async function start(native) {
    vi.resetModules();
    const getRedirectResult = vi.fn(() => Promise.reject(argErr()));
    vi.doMock('firebase/auth', () => ({
      onAuthStateChanged: () => () => {}, getRedirectResult, GoogleAuthProvider: class {}, OAuthProvider: class {}, OAuthCredential: {},
    }));
    vi.doMock('firebase/firestore', () => ({ doc: () => ({}), onSnapshot: () => () => {}, waitForPendingWrites: async () => {} }));
    vi.doMock('../../src/firebase.js', () => ({ auth: { currentUser: null }, db: {}, wipeLocalData: async () => {} }));
    vi.doMock('../../src/native.js', () => ({ isNative: native, nativePlatform: native ? 'ios' : 'web', nativeCredential: async () => ({}), nativeSignOut: async () => {} }));
    vi.doMock('../../src/ui/kit.jsx', () => ({ confirmDialog: async () => true, toast: () => {} }));
    vi.doMock('../../src/lib/appleWeb.js', () => ({ appleWebFailed: () => false, appleWebReady: () => false, appleWebSignIn: async () => null, prepareAppleWeb: async () => {} }));
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('sessionStorage', storage);
    const session = await import('../../src/store/session.js');
    session.startSession();
    await new Promise((r) => setTimeout(r, 0));
    vi.unstubAllGlobals();
    return { session, getRedirectResult };
  }
  it('iPhone and Android apps: no redirect check, no error on the sign in page', async () => {
    const { session, getRedirectResult } = await start(true);
    expect(getRedirectResult).not.toHaveBeenCalled();
    expect(session.authError.value).toBe(null);
  });
  it('the website: still checks, and the argument error is not shown', async () => {
    const { session, getRedirectResult } = await start(false);
    expect(getRedirectResult).toHaveBeenCalled();
    expect(session.authError.value).toBe(null);
  });
});

describe('R5-14: no Apple sign in in the Android app', () => {
  it('Apple is offered on the website and iPhone only', () => {
    expect(appleOffered('web')).toBe(true);
    expect(appleOffered('ios')).toBe(true);
    expect(appleOffered('android')).toBe(false);
  });
  it('an Apple-linked account is deleted without Apple on Android only', () => {
    expect(deleteWithoutApple('android', ['apple.com', 'google.com'])).toBe(true);
    expect(deleteWithoutApple('android', ['google.com'])).toBe(false);
    expect(deleteWithoutApple('ios', ['apple.com'])).toBe(false);
    expect(deleteWithoutApple('web', ['apple.com'])).toBe(false);
  });
  it('anything still asking for Apple on Android gets a plain message', () => {
    expect(appleNotHere()).toMatchObject({ code: 'gt/apple-not-here' });
    expect(appleNotHere().userMessage).not.toMatch(/—/);
  });
  it('the sign in page, Link Apple and Confirm with Apple are all behind the check', () => {
    expect(src('screens/Login.jsx')).toMatch(/appleOffered\(nativePlatform\) && <button class="btn apple block"/);
    const settings = src('screens/Settings.jsx');
    expect(settings).toMatch(/!linked\.includes\('apple\.com'\) && appleOffered\(nativePlatform\)/);
    expect(settings).toMatch(/methods\.includes\('apple\.com'\) && appleOffered\(nativePlatform\) && <button class="btn apple block"/);
    expect(src('store/session.js').match(/if \(name === 'apple' && !appleOffered\(nativePlatform\)\) throw appleNotHere\(\);/g)).toHaveLength(2);
    expect(src('store/account.js')).toMatch(/!deleteWithoutApple\(nativePlatform, signInMethods\(\)\)/);
  });
});

describe('R5-10: store wording for the platform the app runs on', () => {
  it('the iPhone app never names Google Play or Android', () => {
    for (const text of [inTheApps('ios'), appleDeleteNote('ios')]) expect(text).not.toMatch(/Google|Android|Play/);
    expect(inTheApps('android')).not.toMatch(/App Store|iPhone/);
    expect(inTheApps('web')).toBe('In the App Store and Google Play apps');
  });
  it('the privacy page has no fixed store names left in its text', () => {
    const page = src('screens/Privacy.jsx').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(page).not.toMatch(/Google Play|Android/);
    expect(page).toMatch(/\{inTheApps\(nativePlatform\)\} you can choose to import/);
  });
});

describe('R5-9: hide this person', () => {
  it('keeps a tidy list of ids, never myself, with the oldest going first past the limit', () => {
    expect(withHidden(['a'], 'b', 'me')).toEqual(['a', 'b']);
    expect(withHidden(['a', 'b'], 'a', 'me')).toEqual(['b', 'a']);
    expect(withHidden(['a'], 'me', 'me')).toEqual(['a']);
    expect(withHidden(['a'], '', 'me')).toEqual(['a']);
    const full = Array.from({ length: HIDDEN_MAX }, (_, i) => `u${i}`);
    const next = withHidden(full, 'new', 'me');
    expect(next).toHaveLength(HIDDEN_MAX);
    expect(next[0]).toBe('u1');
    expect(next[HIDDEN_MAX - 1]).toBe('new');
    expect(withoutHidden(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('leaves out invites from someone I have hidden', () => {
    const invites = [{ id: '1', fromUid: 'a' }, { id: '2', fromUid: 'b' }];
    expect(notFromHidden(invites, ['a']).map((i) => i.id)).toEqual(['2']);
    expect(isHidden('', ['a'])).toBe(false);
  });
  it('folds away the title of a party from someone I have hidden', () => {
    const party = { title: 'Rude words', createdBy: 'a' };
    expect(hiddenParty(party, ['a'])).toBe(true);
    expect(partyTitle(party, ['a'])).toBe(HIDDEN_PARTY_TITLE);
    expect(partyTitle(party, ['b'])).toBe('Rude words');
    expect(HIDDEN_PARTY_TITLE).not.toMatch(/—/);
  });
  it('names the admins to ask, unless I am one', () => {
    const members = [
      { uid: 'me', role: 'member', displayName: 'Me' }, { uid: 'mia', role: 'admin', displayName: 'Mia' },
      { uid: 'ravi', role: 'admin', displayName: 'Ravi' }, { uid: 'rex', role: 'member', displayName: 'Rex' },
    ];
    expect(adminsToAsk(members, 'me', 'rex')).toEqual(['Mia', 'Ravi']);
    expect(adminsToAsk(members, 'me', 'mia')).toEqual(['Ravi']);
    expect(adminsToAsk(members, 'mia', 'rex')).toEqual([]);
    expect(orList(['Mia'])).toBe('Mia');
    expect(orList(['Mia', 'Ravi', 'Sam'])).toBe('Mia, Ravi or Sam');
  });
  it('the avatar never shows a hidden person\'s photo', () => {
    expect(src('ui/kit.jsx')).toMatch(/const photo = isHidden\(uid\) \? null : given;/);
  });
});

describe('R5-9: report a person or a party', () => {
  it('names the group and the person or party, by id only, never myself', () => {
    expect(reportFields({ calId: 'c1', uid: 'mia', name: 'Mia' }, 'me')).toEqual({ calId: 'c1', aboutUid: 'mia' });
    expect(reportFields({ calId: 'c1', partyId: 'p1', uid: 'mia' }, 'me')).toEqual({ calId: 'c1', partyId: 'p1', aboutUid: 'mia' });
    expect(reportFields({ calId: 'c1', partyId: 'p1', uid: 'me' }, 'me')).toEqual({ calId: 'c1', partyId: 'p1' });
    expect(reportFields({ calId: 'c1', uid: 'me' }, 'me')).toEqual({});
    expect(reportFields(null, 'me')).toEqual({});
  });
  it('everyone can open a person\'s sheet in People, and parties have a Report link', () => {
    const people = src('screens/PeopleTab.jsx');
    expect(people).toMatch(/const canOpen = m\.uid !== me;/);
    expect(people).toMatch(/Report \{first\}/);
    expect(people).toMatch(/Hide \{first\}/);
    expect(src('screens/Party.jsx')).toMatch(/Report this party/);
  });
});
