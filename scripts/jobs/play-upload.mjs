// Sends a signed .aab to a Google Play testing track with the Play Developer API.
//
//   node scripts/jobs/play-upload.mjs <file.aab> [track]
//
// Uses the FIREBASE_SERVICE_ACCOUNT secret. That account must be invited in Play
// Console with "Release apps to testing tracks", and the Google Play Android
// Developer API must be switched on for the project. Google insists the very first
// .aab is uploaded by hand in Play Console; until then this says so and stops.
import { createSign } from 'node:crypto';
import { readFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PKG = JSON.parse(readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const [aab, asked = 'open'] = process.argv.slice(2);
// Play Console's names to the API's: open testing is "beta", closed testing is "alpha".
const track = ({ open: 'beta', closed: 'alpha' })[asked] || asked;
const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
const summary = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`); };

async function token() {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const sig = createSign('RSA-SHA256').update(body).sign(account.private_key).toString('base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${sig}` }) });
  const data = await res.json();
  if (!res.ok) throw new Error(`Google sign in for the service account failed (${res.status}).`);
  return data.access_token;
}

const auth = { Authorization: `Bearer ${await token()}` };
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`;
async function call(method, url, body, headers = {}) {
  const res = await fetch(url, { method, headers: { ...auth, ...(body && !(body instanceof Buffer) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body instanceof Buffer ? body : body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(`Google Play said ${res.status}: ${(data.error && data.error.message) || 'no details'}`); e.status = res.status; throw e; }
  return data;
}

let edit;
try {
  edit = await call('POST', `${API}/edits`, {});
} catch (e) {
  if (e.status === 404 || e.status === 403) {
    summary('Google Play is not ready for automatic uploads yet.');
    summary('- If the app has never had a build: upload this run\'s .aab by hand once (Play Console, Testing, Internal testing, Create new release).');
    summary('- Otherwise check the service account is invited in Play Console and the Google Play Android Developer API is enabled.');
    summary(`(${e.message})`);
    process.exit(0);
  }
  throw e;
}
const up = await call('POST', `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PKG}/edits/${edit.id}/bundles?uploadType=media`,
  readFileSync(aab), { 'Content-Type': 'application/octet-stream' });
const versionCode = String(up.versionCode);
const release = (status) => ({ track, releases: [{ versionCodes: [versionCode], status }] });
try {
  await call('PUT', `${API}/edits/${edit.id}/tracks/${track}`, release('completed'));
  await call('POST', `${API}/edits/${edit.id}:commit`);
  summary(`Sent version code ${versionCode} to the ${track} testing track. Testers get it within minutes.`);
} catch (e) {
  // Before the app's store listing is finished, Google only accepts draft releases.
  if (!/draft/i.test(e.message)) throw e;
  const again = await call('POST', `${API}/edits`, {});
  await call('POST', `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PKG}/edits/${again.id}/bundles?uploadType=media`,
    readFileSync(aab), { 'Content-Type': 'application/octet-stream' });
  await call('PUT', `${API}/edits/${again.id}/tracks/${track}`, release('draft'));
  await call('POST', `${API}/edits/${again.id}:commit`);
  summary(`Sent version code ${versionCode} to the ${track} track as a draft (Google needs the store listing finished first). Roll it out in Play Console.`);
}
