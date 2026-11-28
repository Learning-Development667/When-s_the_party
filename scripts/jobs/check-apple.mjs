// Checks the Sign in with Apple set-up in Firebase and prints only safe facts
// (this repository is public, so its logs are too). Never prints the private key.
// Run by .github/workflows/check-apple.yml.
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { console.log('FIREBASE_SERVICE_ACCOUNT is not set.'); process.exit(0); }
const account = JSON.parse(raw);
const app = initializeApp({ credential: cert(account), projectId: account.project_id });
const project = account.project_id;
const { access_token: token } = await app.options.credential.getAccessToken();
const H = { Authorization: `Bearer ${token}`, 'x-goog-user-project': project };

const mask = (v) => (v ? `${String(v).slice(0, 3)}... (${String(v).length} characters)` : '(empty)');
const show = (label, v) => console.log(`${label.padEnd(34)} ${v}`);
async function get(url) {
  const r = await fetch(url, { headers: H });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) console.log(`Could not read ${url.split('/v2/')[1] || url}: ${r.status} ${(body.error && body.error.message) || ''}`);
  return r.ok ? body : null;
}

console.log('--- Apple provider in Firebase ---');
const apple = await get(`https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/defaultSupportedIdpConfigs/apple.com`);
if (apple) {
  const flow = (apple.appleSignInConfig && apple.appleSignInConfig.codeFlowConfig) || {};
  const pk = flow.privateKey || '';
  show('Enabled', apple.enabled === true);
  show('Services ID', apple.clientId || '(empty)');
  show('Expected Services ID', 'uk.co.mark1apps.gettogether.web');
  show('Services ID matches', apple.clientId === 'uk.co.mark1apps.gettogether.web');
  show('Team ID', flow.teamId || '(empty)');
  show('Key ID', mask(flow.keyId));
  show('Key ID looks right (10 letters/numbers)', /^[A-Z0-9]{10}$/.test(flow.keyId || ''));
  show('Private key filled in', pk.length > 0 ? 'yes' : 'NO');
  show('Private key has BEGIN line', pk.includes('-----BEGIN PRIVATE KEY-----'));
  show('Private key has END line', pk.includes('-----END PRIVATE KEY-----'));
}

// Ask Apple whether it accepts the key, by sending a deliberately made-up sign in code.
// "invalid_grant" means Apple accepted who we are (only the made-up code was wrong): the key is fine.
// "invalid_client" means Apple rejected the key, Key ID, Team ID or Services ID.
if (apple) {
  const flow = (apple.appleSignInConfig && apple.appleSignInConfig.codeFlowConfig) || {};
  console.log('--- Asking Apple whether it accepts the key ---');
  let key = null; // replaced briefly by a random key for the control test
  try { key = createPrivateKey(flow.privateKey || ''); show('Private key can be read', `yes (${key.asymmetricKeyType}, ${key.asymmetricKeyDetails && key.asymmetricKeyDetails.namedCurve})`); }
  catch (e) { show('Private key can be read', `NO: ${e.message}`); }
  if (key) {
    const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
    const secretFor = (sub) => {
      const now = Math.floor(Date.now() / 1000);
      const body = `${b64({ alg: 'ES256', kid: flow.keyId })}.${b64({ iss: flow.teamId, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub })}`;
      return `${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
    };
    // Control: the same request signed with a brand new random key must be rejected,
    // otherwise this test can't tell a good key from a bad one.
    {
      const { privateKey: fake } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const real = key; key = fake;
      const id = apple.clientId;
      const form = new URLSearchParams({ client_id: id, client_secret: secretFor(id), code: 'made-up-test-code', grant_type: 'authorization_code', redirect_uri: `https://${project}.web.app/__/auth/handler` });
      const r = await fetch('https://appleid.apple.com/auth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
      const out = await r.json().catch(() => ({}));
      show('Control (random wrong key)', out.error === 'invalid_client' ? 'rejected, as it should be: the test is reliable' : `NOT rejected (${out.error || r.status}): the test can't be trusted`);
      key = real;
    }
    for (const id of [apple.clientId, 'uk.co.mark1apps.gettogether']) {
      const form = new URLSearchParams({ client_id: id, client_secret: secretFor(id), code: 'made-up-test-code', grant_type: 'authorization_code', redirect_uri: `https://${project}.web.app/__/auth/handler` });
      const r = await fetch('https://appleid.apple.com/auth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
      const out = await r.json().catch(() => ({}));
      const verdict = out.error === 'invalid_grant' ? 'ACCEPTED (key is fine for this ID)' : out.error === 'invalid_client' ? 'REJECTED (invalid_client)' : `${r.status} ${out.error || ''}`;
      show(`Apple's answer for ${id}`, verdict);
    }
  }
}

console.log('--- Web addresses allowed to sign in ---');
const cfg = await get(`https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/config`);
if (cfg) show('Authorised domains', (cfg.authorizedDomains || []).join(', '));

console.log('--- What Firebase sends to Apple ---');
try {
  const apps = await get(`https://firebase.googleapis.com/v1beta1/projects/${project}/webApps`);
  const web = apps && apps.apps && apps.apps[0];
  const conf = web && await get(`https://firebase.googleapis.com/v1beta1/projects/${project}/webApps/${web.appId}/config`);
  if (conf && conf.apiKey) {
    const host = `${project}.web.app`;
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${conf.apiKey}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Referer: `https://${host}/` },
      body: JSON.stringify({ providerId: 'apple.com', continueUri: `https://${host}/__/auth/handler` }),
    });
    const body = await r.json();
    if (!r.ok) show('Firebase refused to start Apple sign in', (body.error && body.error.message) || r.status);
    else {
      const u = new URL(body.authUri);
      show('Goes to', u.origin + u.pathname);
      show('client_id sent to Apple', u.searchParams.get('client_id'));
      show('redirect_uri sent to Apple', u.searchParams.get('redirect_uri'));
      show('response_mode', u.searchParams.get('response_mode'));
    }
  }
} catch (e) { console.log('Could not test the sign in start:', e.message); }

console.log('--- Has anyone signed in with Apple yet? ---');
let apples = 0; let total = 0; let next;
do {
  const page = await getAuth().listUsers(1000, next);
  for (const u of page.users) { total += 1; if (u.providerData.some((p) => p.providerId === 'apple.com')) apples += 1; }
  next = page.pageToken;
} while (next);
show('Accounts in total', total);
show('Accounts with Apple sign in', apples);
