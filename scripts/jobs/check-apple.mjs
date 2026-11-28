// Checks the Sign in with Apple set-up in Firebase and prints only safe facts
// (this repository is public, so its logs are too). Never prints the private key.
// Run by .github/workflows/check-apple.yml.
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createPrivateKey } from 'node:crypto';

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

// Note: Apple can't be asked whether it accepts the key without a real sign in: it checks the
// sign in code before the key, so a made-up code fails the same way with a good or a bad key
// (proved with a random key on 28 Nov 2026). So this only checks the key can be read.
if (apple) {
  const flow = (apple.appleSignInConfig && apple.appleSignInConfig.codeFlowConfig) || {};
  try { const key = createPrivateKey(flow.privateKey || ''); show('Private key can be read', `yes (${key.asymmetricKeyType}, ${key.asymmetricKeyDetails && key.asymmetricKeyDetails.namedCurve})`); }
  catch (e) { show('Private key can be read', `NO: ${e.message}`); }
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
