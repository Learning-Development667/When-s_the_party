// After a build is uploaded: waits for Apple to finish processing it, then
// fills in "What to Test", adds it to the external "Public" TestFlight group
// and sends it for Beta App Review. The internal "Team" group gets builds by
// itself (automatic distribution), so it isn't touched here.
//
//   APP_VERSION=1.12.20 APP_BUILD=103 node scripts/store/testflight-distribute.mjs
//
// Uses the APP_STORE_* secrets. Prints only safe facts.
import { readFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ascFromEnv } from './asc.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BUNDLE = JSON.parse(readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const GROUP = process.env.TESTFLIGHT_GROUP || 'Public';
const WHAT_TO_TEST = 'Find a date with friends: make a group, invite someone, mark the days you can and can\'t make it, and check the Best dates. Found a problem? Tap Give feedback on the home page.';
const version = process.env.APP_VERSION;
const buildNumber = process.env.APP_BUILD;
const summary = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = encodeURIComponent;

if (!version || !buildNumber) throw new Error('APP_VERSION and APP_BUILD are needed.');
const asc = ascFromEnv();

const app = (await asc.call('GET', `/v1/apps?filter[bundleId]=${q(BUNDLE)}&fields[apps]=bundleId`)).data.find((a) => a.attributes.bundleId === BUNDLE);
if (!app) throw new Error('The app is not in App Store Connect.');

// 1. Wait for Apple to finish processing (usually 5 to 30 minutes).
let build = null;
const until = Date.now() + 55 * 60 * 1000;
while (Date.now() < until) {
  const found = await asc.call('GET', `/v1/builds?filter[app]=${app.id}&filter[version]=${q(buildNumber)}&filter[preReleaseVersion.version]=${q(version)}&fields[builds]=processingState,version&limit=5`);
  build = (found.data || [])[0] || null;
  const state = build ? build.attributes.processingState : 'NOT_THERE_YET';
  console.log(`${new Date().toISOString().slice(11, 16)} build ${version} (${buildNumber}): ${state}`);
  if (state === 'VALID') break;
  if (state === 'FAILED' || state === 'INVALID') { summary(`Apple could not process build ${version} (${buildNumber}): ${state}. Check the email from App Store Connect.`); process.exit(1); }
  await sleep(60 * 1000);
}
if (!build || build.attributes.processingState !== 'VALID') { summary(`Build ${version} (${buildNumber}) was still processing after 55 minutes. Add it to the ${GROUP} group by hand, or run this workflow again later.`); process.exit(0); }

// 2. "What to Test" (en-GB).
try {
  const locs = await asc.call('GET', `/v1/builds/${build.id}/betaBuildLocalizations`);
  const gb = (locs.data || []).find((l) => l.attributes.locale === 'en-GB');
  if (gb) await asc.call('PATCH', `/v1/betaBuildLocalizations/${gb.id}`, { data: { type: 'betaBuildLocalizations', id: gb.id, attributes: { whatsNew: WHAT_TO_TEST } } });
  else await asc.call('POST', '/v1/betaBuildLocalizations', { data: { type: 'betaBuildLocalizations', attributes: { locale: 'en-GB', whatsNew: WHAT_TO_TEST }, relationships: { build: { data: { type: 'builds', id: build.id } } } } });
  console.log('What to Test: set.');
} catch (e) { console.log(`What to Test: not set (${e.message}).`); }

// 3. Add it to the external group.
const groups = await asc.call('GET', `/v1/betaGroups?filter[app]=${app.id}&filter[name]=${q(GROUP)}&limit=10`);
const group = (groups.data || []).find((g) => g.attributes.name === GROUP);
if (!group) { summary(`There is no TestFlight group called "${GROUP}" yet, so build ${version} (${buildNumber}) only went to internal testers.`); process.exit(0); }
await asc.call('POST', `/v1/betaGroups/${group.id}/relationships/builds`, { data: [{ type: 'builds', id: build.id }] });
console.log(`Added to the ${GROUP} group.`);

// 4. Send it for Beta App Review (Apple sometimes approves later builds straight away).
try {
  await asc.call('POST', '/v1/betaAppReviewSubmissions', { data: { type: 'betaAppReviewSubmissions', relationships: { build: { data: { type: 'builds', id: build.id } } } } });
  summary(`Build ${version} (${buildNumber}) is in the ${GROUP} TestFlight group and has been sent for Beta App Review.`);
} catch (e) {
  // Usually "already submitted", "doesn't need review" or "another build is waiting for review".
  summary(`Build ${version} (${buildNumber}) is in the ${GROUP} TestFlight group, but Apple didn't take it for review yet: ${e.message}`);
}
