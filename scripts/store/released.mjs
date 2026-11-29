// Has this version already gone to TestFlight? Asks App Store Connect, so the
// daily release needs nothing written anywhere. Writes go=true|false to GITHUB_OUTPUT.
import { readFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ascFromEnv } from './asc.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BUNDLE = JSON.parse(readFileSync(path.join(root, 'capacitor.config.json'), 'utf8')).appId;
const VERSION = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const force = process.env.FORCE === 'true';
const q = encodeURIComponent;

const asc = ascFromEnv();
const app = (await asc.call('GET', `/v1/apps?filter[bundleId]=${q(BUNDLE)}&fields[apps]=bundleId`)).data.find((a) => a.attributes.bundleId === BUNDLE);
const found = await asc.call('GET', `/v1/preReleaseVersions?filter[app]=${app.id}&filter[version]=${q(VERSION)}&limit=1`);
const already = (found.data || []).length > 0;
const go = force || !already;
const line = already && !force ? `Version ${VERSION} has already been released. Nothing to do.` : `Releasing version ${VERSION}.`;
console.log(line);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `go=${go}\nversion=${VERSION}\n`);
