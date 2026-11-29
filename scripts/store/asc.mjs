// A tiny App Store Connect API client. Uses the three APP_STORE_* secrets to make a
// short-lived token (20 minutes) and calls Apple. Never prints the key or the token.
import { createPrivateKey, sign } from 'node:crypto';

export function ascFromEnv(env = process.env) {
  const keyId = (env.APP_STORE_KEY_ID || '').trim();
  const issuer = (env.APP_STORE_ISSUER_ID || '').trim();
  const pem = (env.APP_STORE_PRIVATE_KEY || '').trim();
  if (!keyId || !issuer || !pem) throw new Error('The APP_STORE_KEY_ID, APP_STORE_ISSUER_ID and APP_STORE_PRIVATE_KEY secrets are needed.');
  const key = createPrivateKey(pem);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  let cached = null;
  const token = () => {
    const now = Math.floor(Date.now() / 1000);
    if (cached && cached.exp - now > 60) return cached.jwt;
    const body = `${b64({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${b64({ iss: issuer, iat: now, exp: now + 1200, aud: 'appstoreconnect-v1' })}`;
    const sig = sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    cached = { jwt: `${body}.${sig}`, exp: now + 1200 };
    return cached.jwt;
  };

  async function call(method, path, body) {
    const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
      method,
      headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) {
      const detail = ((data && data.errors) || []).map((e) => e.detail || e.title).join('; ');
      const err = new Error(`Apple said ${res.status} to ${method} ${path.split('?')[0]}${detail ? `: ${detail}` : ''}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }
  return { call, keyId, issuer, pem };
}
