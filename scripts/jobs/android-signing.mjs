// Gets the Google Play upload key for the store build, without Mark ever handling it.
//
//   node scripts/jobs/android-signing.mjs <output folder>
//
// Made once with keytool, then reused. Kept in Firestore at ciSigning/android,
// AES-256-GCM encrypted with a key derived from the service account's private key,
// in a collection the security rules deny to every app user. Google Play App
// Signing holds the real app signing key; this is only the upload key, which Play
// Console can reset if it is ever lost (Setup, App signing, Request upload key reset).
//
// Writes upload.p12 into the folder and GT_UPLOAD_STORE / GT_UPLOAD_PASSWORD to
// GITHUB_ENV (the password is masked in the logs).
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, appendFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const out = path.resolve(process.argv[2] || 'signing');
mkdirSync(out, { recursive: true });
const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is needed.');
const account = JSON.parse(raw);
initializeApp({ credential: cert(account), projectId: account.project_id });
const store = getFirestore().doc('ciSigning/android');

const secret = createHash('sha256').update(`gt-android-upload:${account.private_key}`).digest();
const seal = (buf) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', secret, iv);
  const data = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
};
const unseal = (b64) => {
  const buf = Buffer.from(b64, 'base64');
  const d = createDecipheriv('aes-256-gcm', secret, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
};

const file = path.join(out, 'upload.p12');
const snap = await store.get();
let password;
if (snap.exists) {
  const saved = snap.data();
  try {
    const opened = JSON.parse(unseal(saved.blob).toString('utf8'));
    writeFileSync(file, Buffer.from(opened.store, 'base64'), { mode: 0o600 });
    password = opened.password;
    console.log('Using the saved upload key.');
  } catch {
    // Never quietly make a new key: Play would refuse builds signed with it.
    console.log('The saved upload key could not be opened (the Firebase service account key was probably replaced).');
    console.log('Fix: in Play Console, Test and release, App integrity, request an upload key reset, then delete ciSigning/android in Firestore and run again.');
    process.exit(1);
  }
} else {
  password = randomBytes(24).toString('hex');
  rmSync(file, { force: true });
  execFileSync('keytool', ['-genkeypair', '-alias', 'upload', '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10000',
    '-storetype', 'PKCS12', '-keystore', file, '-storepass', password, '-keypass', password,
    '-dname', 'CN=Mark 1 Apps Ltd, O=Mark 1 Apps Ltd, C=GB'], { stdio: 'ignore' });
  const blob = seal(Buffer.from(JSON.stringify({ store: readFileSync(file).toString('base64'), password })));
  await store.set({ blob, made: FieldValue.serverTimestamp() });
  console.log('Made a new upload key and saved it (encrypted) for next time.');
}
if (process.env.GITHUB_ENV) {
  console.log(`::add-mask::${password}`);
  appendFileSync(process.env.GITHUB_ENV, `GT_UPLOAD_STORE=${file}\nGT_UPLOAD_PASSWORD=${password}\n`);
}
console.log('Upload key is ready.');
process.exit(0);
