// Gets the Firebase settings the store apps need, so nobody has to download
// or paste config files by hand.
//
//   node scripts/native-config.mjs
//
// With the FIREBASE_SERVICE_ACCOUNT secret present (GitHub Actions) it:
//   1. finds or registers the Android and iPhone apps in the Firebase project
//   2. writes android/app/google-services.json and ios/App/App/GoogleService-Info.plist
//   3. writes .env.native with the web settings and the public web address
//   4. adds Google sign in's return address to the iPhone app's Info.plist
// Without the secret it writes harmless stand-in files, which is enough to
// check that the apps compile.
//
// None of these files are committed (see .gitignore). They hold no secrets,
// but they belong to one Firebase project.
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_ID = JSON.parse(readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const NAME = 'The Get Together';
const ANDROID_FILE = path.join(root, 'android/app/google-services.json');
const IOS_FILE = path.join(root, 'ios/App/App/GoogleService-Info.plist');
const INFO_PLIST = path.join(root, 'ios/App/App/Info.plist');
const ENV_FILE = path.join(root, '.env.native');

function standIns() {
  writeFileSync(ANDROID_FILE, JSON.stringify({
    project_info: { project_number: '000000000000', project_id: 'demo-get-together', storage_bucket: 'demo-get-together.appspot.com' },
    client: [{
      client_info: { mobilesdk_app_id: '1:000000000000:android:0000000000000000000000', android_client_info: { package_name: APP_ID } },
      oauth_client: [{ client_id: '000000000000-standin.apps.googleusercontent.com', client_type: 3 }],
      api_key: [{ current_key: 'stand-in-key-for-compile-check-only' }],
      services: { appinvite_service: { other_platform_oauth_client: [] } },
    }],
    configuration_version: '1',
  }, null, 2));
  const pairs = {
    API_KEY: 'stand-in-key-for-compile-check-only', GCM_SENDER_ID: '000000000000', PLIST_VERSION: '1', BUNDLE_ID: APP_ID,
    PROJECT_ID: 'demo-get-together', STORAGE_BUCKET: 'demo-get-together.appspot.com', GOOGLE_APP_ID: '1:000000000000:ios:0000000000000000000000',
    CLIENT_ID: '000000000000-standin.apps.googleusercontent.com', REVERSED_CLIENT_ID: 'com.googleusercontent.apps.000000000000-standin',
  };
  writeFileSync(IOS_FILE, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${
    Object.entries(pairs).map(([k, v]) => `\t<key>${k}</key>\n\t<string>${v}</string>`).join('\n')}\n</dict>\n</plist>\n`);
  writeFileSync(ENV_FILE, 'VITE_PUBLIC_URL=https://demo-get-together.web.app\n');
  console.log('No Firebase secret found: wrote stand-in config files (compile check only).');
}

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { standIns(); process.exit(0); }

const account = JSON.parse(raw);
const project = account.project_id;
const tmp = mkdtempSync(path.join(tmpdir(), 'gt-'));
const keyFile = path.join(tmp, 'key.json');
writeFileSync(keyFile, raw, { mode: 0o600 });

function firebase(...args) {
  const out = execFileSync('npx', ['--no-install', 'firebase', ...args, '--project', project, '--json', '--non-interactive'], {
    cwd: root, env: { ...process.env, GOOGLE_APPLICATION_CREDENTIALS: keyFile }, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(out.slice(out.indexOf('{')));
  if (parsed.status && parsed.status !== 'success') throw new Error(`firebase ${args[0]} failed`);
  return parsed.result;
}

try {
  const apps = firebase('apps:list');
  const find = (platform, key) => apps.find((a) => a.platform === platform && (!key || a[key] === APP_ID || a.namespace === APP_ID));
  const web = find('WEB');
  if (!web) throw new Error('No web app is registered in the Firebase project yet. Finish SETUP.md Part 2 first.');
  let android = find('ANDROID', 'packageName');
  if (!android) { android = firebase('apps:create', 'ANDROID', NAME, '--package-name', APP_ID); console.log('Registered the Android app in Firebase.'); }
  let ios = find('IOS', 'bundleId');
  if (!ios) { ios = firebase('apps:create', 'IOS', NAME, '--bundle-id', APP_ID); console.log('Registered the iPhone app in Firebase.'); }

  const contents = (result) => result.fileContents || (result.sdkConfig && JSON.stringify(result.sdkConfig)) || '';
  writeFileSync(ANDROID_FILE, contents(firebase('apps:sdkconfig', 'ANDROID', android.appId)));
  const plist = contents(firebase('apps:sdkconfig', 'IOS', ios.appId));
  writeFileSync(IOS_FILE, plist);

  const webResult = firebase('apps:sdkconfig', 'WEB', web.appId);
  let webConfig = webResult.sdkConfig;
  if (!webConfig) { const text = contents(webResult); webConfig = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); }
  writeFileSync(ENV_FILE, `VITE_FIREBASE_CONFIG=${JSON.stringify(webConfig)}\nVITE_PUBLIC_URL=https://${project}.web.app\n`);

  // Google sign in on iPhone returns to the app through this address.
  const reversed = (/<key>REVERSED_CLIENT_ID<\/key>\s*<string>([^<]+)<\/string>/.exec(plist) || [])[1];
  if (reversed) {
    const info = readFileSync(INFO_PLIST, 'utf8');
    if (!info.includes(reversed)) writeFileSync(INFO_PLIST, info.replace('<string>gettogether</string>', `<string>gettogether</string>\n\t\t\t\t<string>${reversed}</string>`));
  }
  console.log('Firebase config for the store apps is ready.');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
