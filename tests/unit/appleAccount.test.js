// Store review rules for Sign in with Apple (beta round 3, items 9 to 13):
// Apple's first time name is kept, deleting an account revokes the Apple sign in,
// and the native files say what the app really does.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  nameFromApple, keepAppleGrant, hasAppleGrant, takeAppleGrant, forgetAppleGrant, revokeRequest, GRANT_MS,
} from '../../src/lib/appleAccount.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe("Apple's name on the first sign in", () => {
  it('joins first and last name, and copes with either missing', () => {
    expect(nameFromApple({ name: { firstName: 'Sam', lastName: 'Jones' } })).toBe('Sam Jones');
    expect(nameFromApple({ name: { firstName: ' Sam ', lastName: '' } })).toBe('Sam');
    expect(nameFromApple({ name: { lastName: 'Jones' } })).toBe('Jones');
  });
  it('is empty when Apple sends no name (every sign in after the first)', () => {
    expect(nameFromApple(undefined)).toBe('');
    expect(nameFromApple({})).toBe('');
    expect(nameFromApple({ email: 'a@b.co' })).toBe('');
  });
  it('never runs past the 40 letters a display name can have', () => {
    expect(nameFromApple({ name: { firstName: 'A'.repeat(30), lastName: 'B'.repeat(30) } })).toHaveLength(40);
  });
});

describe("Apple's code for revoking the sign in", () => {
  afterEach(() => forgetAppleGrant());

  it('is kept for a little under five minutes, then forgotten', () => {
    keepAppleGrant({ code: 'c1', redirectUri: 'https://x/__/auth/handler' }, 1000);
    expect(hasAppleGrant(1000 + GRANT_MS - 1)).toBe(true);
    expect(hasAppleGrant(1000 + GRANT_MS)).toBe(false);
    expect(GRANT_MS).toBeLessThan(5 * 60 * 1000);
  });
  it('can only be used once (Apple codes work once)', () => {
    keepAppleGrant({ code: 'c1' }, 0);
    expect(takeAppleGrant(10)).toMatchObject({ code: 'c1' });
    expect(takeAppleGrant(20)).toBeNull();
    expect(hasAppleGrant(30)).toBe(false);
  });
  it('a stale code is never handed out', () => {
    keepAppleGrant({ code: 'old' }, 0);
    expect(takeAppleGrant(GRANT_MS + 1)).toBeNull();
  });
  it('ignores a sign in that brought no code', () => {
    keepAppleGrant({}, 0);
    expect(hasAppleGrant(1)).toBe(false);
    keepAppleGrant({ accessToken: 'at' }, 0);
    expect(takeAppleGrant(1)).toMatchObject({ code: null, accessToken: 'at' });
  });
  it('a newer code replaces an older one', () => {
    keepAppleGrant({ code: 'first' }, 0);
    keepAppleGrant({ code: 'second' }, 5);
    expect(takeAppleGrant(6).code).toBe('second');
  });
});

describe('the revoke request', () => {
  it('asks Firebase to revoke the Apple code (tokenType CODE), with the website redirect address', () => {
    const { url, init } = revokeRequest({ apiKey: 'k y', idToken: 'id', code: 'abc', redirectUri: 'https://site/__/auth/handler' });
    expect(url).toBe('https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=k%20y');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      providerId: 'apple.com', tokenType: 'CODE', token: 'abc', idToken: 'id', redirectUri: 'https://site/__/auth/handler',
    });
  });
  it('leaves the redirect address out for the store apps', () => {
    const { init } = revokeRequest({ apiKey: 'k', idToken: 'id', code: 'abc' });
    expect(JSON.parse(init.body)).not.toHaveProperty('redirectUri');
  });
  it('goes to the local auth emulator when testing', () => {
    const { url } = revokeRequest({ apiKey: 'k', idToken: 'id', code: 'abc', emulator: { protocol: 'http', host: '127.0.0.1', port: 9099 } });
    expect(url).toBe('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=k');
  });
});

describe('the phone sign in sheet', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('@capacitor-firebase/authentication'); });

  async function nativeWith(result) {
    vi.resetModules();
    vi.stubGlobal('window', { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } });
    vi.doMock('@capacitor-firebase/authentication', () => ({
      FirebaseAuthentication: { signInWithApple: async () => result, signInWithGoogle: async () => result },
    }));
    return import('../../src/native.js');
  }

  it("passes on Apple's name and authorisation code", async () => {
    const { nativeCredential } = await nativeWith({
      user: { displayName: 'Sam Jones' },
      credential: { idToken: 'tok', nonce: 'n', authorizationCode: 'code1' },
    });
    expect(await nativeCredential('apple')).toEqual({
      providerId: 'apple.com', idToken: 'tok', accessToken: null, rawNonce: 'n', authorizationCode: 'code1', displayName: 'Sam Jones',
    });
  });
  it('copes with no name and no code (later sign ins)', async () => {
    const { nativeCredential } = await nativeWith({ user: null, credential: { idToken: 'tok', nonce: 'n' } });
    const got = await nativeCredential('apple');
    expect(got.displayName).toBe('');
    expect(got.authorizationCode).toBeNull();
  });
});

describe('what the store apps tell people', () => {
  it("the iPhone's calendar question matches what is saved", () => {
    const plist = read('ios/App/App/Info.plist');
    expect(plist).not.toMatch(/Only Busy or Free for each day is saved/);
    expect(plist.match(/Only a mark for each day, such as Busy, Maybe or Free, is saved\./g)).toHaveLength(2);
    expect(plist).not.toMatch(/—/);
  });
  it('the privacy policy is current and has a deletion section to link to', () => {
    const page = read('src/screens/Privacy.jsx');
    expect(page).not.toMatch(/Only Busy or Free for each day is saved/);
    expect(page).toMatch(/Last updated: December 2026/);
    expect(page).toMatch(/id="delete-account"/);
    expect(page).toMatch(/Feedback you send/);
    expect(page).toMatch(/Email addresses you invite/);
    expect(page).toMatch(/tell Apple to forget The Get Together/);
    expect(page).not.toMatch(/—/);
  });
  it('the Android app declares the camera, so Take a photo can ask for it', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toMatch(/<uses-permission android:name="android.permission.CAMERA" \/>/);
    expect(manifest).toMatch(/android.hardware.camera" android:required="false"/);
  });
});
