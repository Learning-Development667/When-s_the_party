// Checks the three App Store secrets work, without printing any of them.
// Makes a short-lived App Store Connect token from the key and asks Apple for
// the team's apps. Prints only safe facts: which secrets are present and in the
// right shape, whether Apple accepted the key, and whether The Get Together
// app record exists yet.
import { createPrivateKey, sign } from 'node:crypto';

const BUNDLE = 'uk.co.mark1apps.gettogether';
const keyId = (process.env.APP_STORE_KEY_ID || '').trim();
const issuer = (process.env.APP_STORE_ISSUER_ID || '').trim();
const pem = (process.env.APP_STORE_PRIVATE_KEY || '').trim();
let ok = true;
const say = (good, text) => { console.log(`${good ? 'OK  ' : 'FIX '} ${text}`); if (!good) ok = false; };

say(/^[A-Z0-9]{10}$/.test(keyId), `APP_STORE_KEY_ID is 10 letters and numbers${keyId ? ` (ends ...${keyId.slice(-2)})` : ' (missing)'}`);
say(/^[0-9a-f-]{36}$/.test(issuer), 'APP_STORE_ISSUER_ID looks like an Issuer ID');
say(pem.includes('BEGIN PRIVATE KEY') && pem.includes('END PRIVATE KEY'), 'APP_STORE_PRIVATE_KEY has its BEGIN and END lines');

let key = null;
try { key = createPrivateKey(pem); say(true, 'APP_STORE_PRIVATE_KEY can be read as a key'); }
catch { say(false, 'APP_STORE_PRIVATE_KEY can be read as a key'); }

if (key && ok) {
  const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${b64({ iss: issuer, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' })}`;
  const sig = sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  let res;
  try {
    res = await fetch(`https://api.appstoreconnect.apple.com/v1/apps?filter[bundleId]=${BUNDLE}&fields[apps]=bundleId`, {
      headers: { Authorization: `Bearer ${body}.${sig}` },
    });
  } catch { console.log('FIX  Could not reach Apple. Run the check again in a minute.'); process.exit(1); }
  say(res.ok, `Apple accepted the key (answer ${res.status})`);
  if (res.status === 401) console.log('     Usually the Key ID does not match the key file, or the Issuer ID is wrong.');
  if (res.ok) {
    const data = await res.json();
    const found = (data.data || []).some((a) => a.attributes && a.attributes.bundleId === BUNDLE);
    say(found, found ? 'The Get Together app exists in App Store Connect' : 'The Get Together app is not in App Store Connect yet (Step A)');
  }
}
console.log(ok ? '\nAll good.' : '\nSomething needs fixing (see FIX above).');
process.exit(ok ? 0 : 1);
