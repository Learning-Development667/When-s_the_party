// Keeps the Android build on the newest stable versions of its tools:
// the Android SDK it builds for (compileSdk and targetSdk), the Android Gradle
// plugin, Gradle itself, Google's services plugin and Java (newest LTS).
//
//   node scripts/store/android-latest.mjs          prints current and newest
//   node scripts/store/android-latest.mjs --apply  also updates the files
//
// Runs on GitHub (it needs Google's servers). Writes "changed=true|false" to
// GITHUB_OUTPUT. The workflow only keeps the update if the app still builds.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const file = (p) => path.join(root, p);
const apply = process.argv.includes('--apply');
const stable = (v) => /^\d+(\.\d+)*$/.test(v);
const newest = (list) => list.filter(stable).sort((a, b) => {
  const x = a.split('.').map(Number); const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
  return 0;
}).pop();
async function text(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url} -> ${r.status}`); return r.text(); }
const groupVersions = (xml, artifact) => { const m = new RegExp(`<${artifact} versions="([^"]*)"`).exec(xml); return m ? m[1].split(',') : []; };

const latest = {};
latest.agp = newest(groupVersions(await text('https://dl.google.com/dl/android/maven2/com/android/tools/build/group-index.xml'), 'gradle'));
latest.gms = newest(groupVersions(await text('https://dl.google.com/dl/android/maven2/com/google/gms/group-index.xml'), 'google-services'));
latest.gradle = JSON.parse(await text('https://services.gradle.org/versions/current')).version;
{
  // Newest released Android platform (previews have letters in their names).
  const xml = await text('https://dl.google.com/android/repository/repository2-3.xml');
  const apis = [...xml.matchAll(/path="platforms;android-(\d+)"/g)].map((m) => Number(m[1]));
  latest.sdk = String(Math.max(...apis));
}
latest.java = String(JSON.parse(await text('https://api.adoptium.net/v3/info/available_releases')).most_recent_lts);

const files = {
  build: 'android/build.gradle',
  vars: 'android/variables.gradle',
  wrapper: 'android/gradle/wrapper/gradle-wrapper.properties',
};
const read = (k) => readFileSync(file(files[k]), 'utf8');
const current = {
  agp: /com\.android\.tools\.build:gradle:([\d.]+)/.exec(read('build'))[1],
  gms: /com\.google\.gms:google-services:([\d.]+)/.exec(read('build'))[1],
  gradle: /gradle-([\d.]+)-all\.zip/.exec(read('wrapper'))[1],
  sdk: /compileSdkVersion = (\d+)/.exec(read('vars'))[1],
  java: /java-version: (\d+)/.exec(readFileSync(file('.github/workflows/native.yml'), 'utf8'))[1],
};

let changed = false;
for (const k of Object.keys(latest)) {
  const up = latest[k] && newest([current[k], latest[k]]) !== current[k];
  console.log(`${k.padEnd(7)} now ${current[k].padEnd(9)} newest ${latest[k]}${up ? '  <- update' : ''}`);
  if (up) changed = true;
}

if (apply && changed) {
  const edit = (p, fn) => writeFileSync(file(p), fn(readFileSync(file(p), 'utf8')));
  edit(files.build, (s) => s.replace(/(com\.android\.tools\.build:gradle:)[\d.]+/, `$1${latest.agp}`).replace(/(com\.google\.gms:google-services:)[\d.]+/, `$1${latest.gms}`));
  edit(files.wrapper, (s) => s.replace(/gradle-[\d.]+-all\.zip/, `gradle-${latest.gradle}-all.zip`));
  edit(files.vars, (s) => s.replace(/compileSdkVersion = \d+/, `compileSdkVersion = ${latest.sdk}`).replace(/targetSdkVersion = \d+/, `targetSdkVersion = ${latest.sdk}`));
  for (const wf of ['native.yml', 'android-release.yml', 'deploy.yml', 'iphones.yml', 'android-latest.yml']) {
    try { edit(`.github/workflows/${wf}`, (s) => s.replace(/java-version: \d+/g, `java-version: ${latest.java}`)); } catch { /* not there */ }
  }
  console.log('Files updated.');
}
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
