// Two things Apple asks of apps that offer Sign in with Apple (beta round 3):
//  1. The name Apple gives on the first sign in is used, not asked for again.
//     Apple only sends it that very first time.
//  2. Deleting the account tells Apple to forget the app ("token revocation").
//     That needs a fresh Apple authorisation code (Apple's codes last 5 minutes
//     and work once), which Firebase swaps with Apple using the Sign in with
//     Apple key saved in the Firebase console. No Cloud Function is involved.

/** "Sam Jones" from Apple's website reply ({ name: { firstName, lastName } }), or ''. */
export function nameFromApple(appleUser) {
  const n = appleUser && appleUser.name;
  if (!n) return '';
  return [n.firstName, n.lastName].map((s) => String(s || '').trim()).filter(Boolean).join(' ').slice(0, 40);
}

// Kept a little under Apple's 5 minutes, so the code is still good when it reaches Apple.
export const GRANT_MS = 4.5 * 60 * 1000;

let grant = null; // { code?, accessToken?, redirectUri?, at }

/** Remembers what Apple just handed over, for "Delete my account" in the next few minutes. */
export function keepAppleGrant({ code, accessToken, redirectUri } = {}, now = Date.now()) {
  if (!code && !accessToken) return;
  grant = { code: code || null, accessToken: accessToken || null, redirectUri: redirectUri || null, at: now };
}

/** Is there an Apple code young enough to use? */
export function hasAppleGrant(now = Date.now()) {
  return !!grant && now - grant.at < GRANT_MS;
}

/** The Apple code, once (Apple's codes only work once), or null if there isn't a fresh one. */
export function takeAppleGrant(now = Date.now()) {
  const g = hasAppleGrant(now) ? grant : null;
  grant = null;
  return g;
}

export function forgetAppleGrant() { grant = null; }

/**
 * The request that asks Firebase to revoke an Apple authorisation code. Firebase's own
 * revokeAccessToken() only takes an access token, which the website's Apple sign in and the
 * store apps never get; the phone SDKs send the code as tokenType CODE, and so does this.
 * emulator: auth.emulatorConfig, when the local test emulators are in use.
 */
export function revokeRequest({ apiKey, idToken, code, redirectUri, emulator }) {
  const base = emulator
    ? `${emulator.protocol || 'http'}://${emulator.host}${emulator.port != null ? `:${emulator.port}` : ''}/identitytoolkit.googleapis.com`
    : 'https://identitytoolkit.googleapis.com';
  const body = { providerId: 'apple.com', tokenType: 'CODE', token: code, idToken };
  if (redirectUri) body.redirectUri = redirectUri;
  return {
    url: `${base}/v2/accounts:revokeToken?key=${encodeURIComponent(apiKey)}`,
    init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  };
}
