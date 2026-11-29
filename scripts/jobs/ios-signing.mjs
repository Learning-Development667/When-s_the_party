// Gets everything needed to sign the iPhone app for the App Store, using only the
// App Store Connect key (no Mac, no Xcode, no developer website for Mark).
//
//   node scripts/jobs/ios-signing.mjs <output folder>
//
// 1. Makes sure the app's identifier exists with push notifications and Sign in
//    with Apple switched on.
// 2. Distribution certificate: made once, then reused. Its private key is kept in
//    Firestore at ciSigning/ios, encrypted with a key derived from the App Store
//    private key, in a collection the security rules deny to every app user. Only
//    this job (with FIREBASE_SERVICE_ACCOUNT and the App Store key) can read it.
// 3. A fresh App Store provisioning profile for this build.
//
// Writes key.pem, cert.cer and profile.mobileprovision into the output folder, and
// the profile's UUID and name to GITHUB_OUTPUT. Prints only safe facts.
import { createHash, createCipheriv, createDecipheriv, randomBytes, generateKeyPairSync, X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { ascFromEnv } from '../store/asc.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BUNDLE = JSON.parse(readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const PROFILE_NAME = 'The Get Together App Store (GitHub)';
const out = path.resolve(process.argv[2] || 'signing');
mkdirSync(out, { recursive: true });

const asc = ascFromEnv();
const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is needed to keep the signing certificate safe between builds.');
const account = JSON.parse(raw);
initializeApp({ credential: cert(account), projectId: account.project_id });
const store = getFirestore().doc('ciSigning/ios');

// The stored certificate key is encrypted with a key that comes from the App Store
// private key, so the Firestore copy alone is useless.
const secret = createHash('sha256').update(`gt-ios-signing:${asc.pem}`).digest();
const seal = (text) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', secret, iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
};
const unseal = (b64) => {
  const buf = Buffer.from(b64, 'base64');
  const d = createDecipheriv('aes-256-gcm', secret, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
};
const q = encodeURIComponent;

/* ---------- 1. The app's identifier and its capabilities ---------- */
const ids = await asc.call('GET', `/v1/bundleIds?filter[identifier]=${q(BUNDLE)}&limit=50`);
let bundle = (ids.data || []).find((b) => b.attributes.identifier === BUNDLE);
if (!bundle) {
  bundle = (await asc.call('POST', '/v1/bundleIds', { data: { type: 'bundleIds', attributes: { name: 'The Get Together', identifier: BUNDLE, platform: 'IOS' } } })).data;
  console.log('Registered the app identifier.');
} else console.log('App identifier found.');

const caps = await asc.call('GET', `/v1/bundleIds/${bundle.id}/bundleIdCapabilities`);
const have = new Set((caps.data || []).map((c) => c.attributes.capabilityType));
const want = [
  ['PUSH_NOTIFICATIONS', undefined],
  ['APPLE_ID_AUTH', [{ key: 'APPLE_ID_AUTH_APP_CONSENT', options: [{ key: 'PRIMARY_APP_CONSENT' }] }]],
];
for (const [type, settings] of want) {
  if (have.has(type)) { console.log(`${type}: on`); continue; }
  await asc.call('POST', '/v1/bundleIdCapabilities', { data: {
    type: 'bundleIdCapabilities',
    attributes: { capabilityType: type, ...(settings ? { settings } : {}) },
    relationships: { bundleId: { data: { type: 'bundleIds', id: bundle.id } } },
  } });
  console.log(`${type}: switched on`);
}

/* ---------- 2. Distribution certificate (made once, reused) ---------- */
async function stillValid(saved) {
  if (!saved || !saved.certId || !saved.key || !saved.cert) return null;
  let keyPem;
  try { keyPem = unseal(saved.key); } catch { console.log('The saved certificate was made with a different App Store key. Making a new one.'); return null; }
  try { await asc.call('GET', `/v1/certificates/${saved.certId}`); } catch (e) { if (e.status === 404) { console.log('The saved certificate was revoked. Making a new one.'); return null; } throw e; }
  const x = new X509Certificate(Buffer.from(saved.cert, 'base64'));
  if (new Date(x.validTo).getTime() - Date.now() < 14 * 86400000) { console.log('The saved certificate expires soon. Making a new one.'); return null; }
  return { certId: saved.certId, keyPem, der: Buffer.from(saved.cert, 'base64') };
}

const snap = await store.get();
const saved = snap.exists ? snap.data() : null;
let signing = await stillValid(saved);
if (signing) console.log('Using the saved distribution certificate.');
else {
  // Tidy up our own old certificate (never anyone else's).
  if (saved && saved.certId) {
    try { await asc.call('DELETE', `/v1/certificates/${saved.certId}`); console.log('Revoked the old GitHub certificate.'); } catch { /* already gone */ }
  }
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyPem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const keyFile = path.join(out, 'key.pem');
  writeFileSync(keyFile, keyPem, { mode: 0o600 });
  const csr = execFileSync('openssl', ['req', '-new', '-key', keyFile, '-subj', '/CN=The Get Together GitHub/O=Mark 1 Apps Ltd/C=GB'], { encoding: 'utf8' });
  let made;
  try {
    made = await asc.call('POST', '/v1/certificates', { data: { type: 'certificates', attributes: { certificateType: 'DISTRIBUTION', csrContent: csr } } });
  } catch (e) {
    if (e.status === 409) {
      console.log('\nApple only allows a few distribution certificates per team, and the limit is reached.');
      console.log('Mark: open https://developer.apple.com/account/resources/certificates/list (signed in as the Account Holder),');
      console.log('revoke an old "Distribution" certificate that nothing uses, then run this again.');
    }
    throw e;
  }
  const der = Buffer.from(made.data.attributes.certificateContent, 'base64');
  signing = { certId: made.data.id, keyPem, der };
  await store.set({ certId: signing.certId, key: seal(keyPem), cert: der.toString('base64'), made: FieldValue.serverTimestamp() });
  console.log('Made a new distribution certificate and saved it (encrypted) for next time.');
}
writeFileSync(path.join(out, 'key.pem'), signing.keyPem, { mode: 0o600 });
writeFileSync(path.join(out, 'cert.cer'), signing.der);

/* ---------- 3. A fresh App Store profile ---------- */
const old = await asc.call('GET', `/v1/profiles?filter[name]=${q(PROFILE_NAME)}&limit=50`);
for (const p of old.data || []) {
  try { await asc.call('DELETE', `/v1/profiles/${p.id}`); } catch { /* fine */ }
}
const profile = (await asc.call('POST', '/v1/profiles', { data: {
  type: 'profiles',
  attributes: { name: PROFILE_NAME, profileType: 'IOS_APP_STORE' },
  relationships: {
    bundleId: { data: { type: 'bundleIds', id: bundle.id } },
    certificates: { data: [{ type: 'certificates', id: signing.certId }] },
  },
} })).data;
writeFileSync(path.join(out, 'profile.mobileprovision'), Buffer.from(profile.attributes.profileContent, 'base64'));
console.log('Made a fresh App Store profile.');

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `profile_uuid=${profile.attributes.uuid}\nprofile_name=${PROFILE_NAME}\n`);
}
console.log('Signing is ready.');
process.exit(0);
