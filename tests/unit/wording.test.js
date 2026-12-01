import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { datesNudge } from '../../scripts/jobs/messages.mjs';

// Beta round 2, item 22: a group is always called a "group" on screen. "Calendar" is only for
// the phone's own calendar and the calendar grid itself, so "Delete calendar" can't be read as
// "delete my dates". These are the phrases that used to mean a group.
const RETIRED = [
  /Calendar settings/,
  /Leave calendar/,
  /Delete calendar/,
  /Calendar deleted/,
  /Calendar created/,
  /Join a calendar/,
  /Opening calendar/,
  /Back to the calendar/,
  /\b(this|these|every|other|another|a) calendars?\b(?! (app|file|access|import))/i,
  /\bin (the|your|a) calendars?\b(?! (app|file))/,
  /your calendars\b/,
  /members of a calendar/,
];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(jsx?|mjs)$/.test(name) ? [path] : [];
  });
}

// Only the words people see: string literals and JSX text, not code comments or Firestore paths.
function shownText(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    .replace(/['"`]calendars\/?['"`]/g, '');
}

describe('group wording', () => {
  const sources = [...files('src'), 'scripts/jobs/messages.mjs'];

  it('never calls a group a calendar on screen', () => {
    const found = [];
    for (const path of sources) {
      const lines = shownText(readFileSync(path, 'utf8')).split('\n');
      lines.forEach((line, i) => {
        if (/phone|Google Calendar|calendars\.value|ownCalendar/.test(line)) return;
        for (const re of RETIRED) if (re.test(line)) found.push(`${path}:${i + 1}: ${line.trim().slice(0, 120)}`);
      });
    }
    expect(found).toEqual([]);
  });

  it('the reminder for several groups says "your groups"', () => {
    expect(datesNudge({ calNames: ['A', 'B', 'C'] }).body).toContain('your groups');
    expect(datesNudge({ calNames: ['A', 'B', 'C'] }).body).not.toMatch(/calendar/i);
  });
});
