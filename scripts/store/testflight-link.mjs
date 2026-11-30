// Prints the public TestFlight link for the "Public" group, switching it on if
// Apple has approved a build for it. Prints only safe facts (the link is meant to be shared).
import { readFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ascFromEnv } from './asc.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BUNDLE = JSON.parse(readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const say = (l) => { console.log(l); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${l}\n\n`); };
const q = encodeURIComponent;
const asc = ascFromEnv();
const app = (await asc.call('GET', `/v1/apps?filter[bundleId]=${q(BUNDLE)}&fields[apps]=bundleId`)).data.find((a) => a.attributes.bundleId === BUNDLE);
const group = ((await asc.call('GET', `/v1/betaGroups?filter[app]=${app.id}&filter[name]=Public&limit=5`)).data || []).find((g) => g.attributes.name === 'Public');
if (!group) { say('There is no "Public" TestFlight group yet.'); process.exit(0); }

// Has Apple approved any build for outside testers?
let states = [];
try {
  const builds = await asc.call('GET', `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=10&include=betaAppReviewSubmission,preReleaseVersion&fields[builds]=version,processingState,betaAppReviewSubmission,preReleaseVersion`);
  const subs = (builds.included || []).filter((x) => x.type === 'betaAppReviewSubmissions');
  states = subs.map((x) => x.attributes.betaReviewState);
  const vers = Object.fromEntries((builds.included || []).filter((x) => x.type === 'preReleaseVersions').map((x) => [x.id, x.attributes.version]));
  for (const b of builds.data || []) {
    const sid = b.relationships && b.relationships.betaAppReviewSubmission && b.relationships.betaAppReviewSubmission.data && b.relationships.betaAppReviewSubmission.data.id;
    const sub = subs.find((x) => x.id === sid);
    const v = vers[b.relationships && b.relationships.preReleaseVersion && b.relationships.preReleaseVersion.data && b.relationships.preReleaseVersion.data.id] || '?';
    console.log(`build ${v} (${b.attributes.version}): ${b.attributes.processingState}, review ${sub ? sub.attributes.betaReviewState : 'not submitted'}`);
  }
} catch (e) { say(`Couldn't read the review status: ${e.message}`); }
const approved = states.includes('APPROVED');
say(`Beta App Review: ${states.length ? [...new Set(states)].join(', ') : 'nothing submitted yet'}.`);

let g = group.attributes;
if (approved && !g.publicLinkEnabled) {
  const r = await asc.call('PATCH', `/v1/betaGroups/${group.id}`, { data: { type: 'betaGroups', id: group.id, attributes: { publicLinkEnabled: true, publicLinkLimitEnabled: false } } });
  g = r.data.attributes;
  say('Switched the public link on.');
}
if (g.publicLinkEnabled && g.publicLink) say(`PUBLIC LINK: ${g.publicLink}`);
else say(approved ? 'Approved, but Apple has not made the link yet. Try again in a few minutes.' : 'No public link yet: Apple has to approve the first build for outside testers (usually within a day).');
