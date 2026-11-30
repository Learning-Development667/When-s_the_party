// One-off check of a group's dates, for "no day where we're all free".
// Prints ONLY counts (the repo is public): no names, emails, ids or dates.
//   NAME_MATCH="OD" node scripts/jobs/diag-calendar.mjs
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { scoreRange, statusOn, markingMode, hasAnyDates, DEFAULT_FILTERS } from '../../src/lib/scoring.js';
import { rollingMonths, todayYmd } from '../../src/lib/dates.js';

const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(account), projectId: account.project_id });
const db = getFirestore();
const match = (process.env.NAME_MATCH || '').toLowerCase();

const cals = (await db.collection('calendars').get()).docs.filter((d) => (d.data().name || '').toLowerCase().includes(match));
console.log(`groups whose name contains the search: ${cals.length}`);
const today = todayYmd();
const days = rollingMonths(today, 12).flatMap((m) => m.days);
for (const [n, cal] of cals.entries()) {
  const members = (await cal.ref.collection('members').get()).docs.map((d) => ({ uid: d.id, ...d.data() }));
  const avDocs = (await cal.ref.collection('availability').get()).docs;
  const availability = Object.fromEntries(avDocs.map((d) => [d.id, d.data()]));
  console.log(`\ngroup ${n + 1}: ${members.length} members, ${avDocs.length} availability docs`);
  members.forEach((m, i) => {
    const av = availability[m.uid];
    const counts = { f: 0, b: 0, m: 0, a: 0, e: 0 };
    for (const d of days) { const st = statusOn(av, d, { own: false }); counts[st] = (counts[st] || 0) + 1; }
    console.log(`  person ${i + 1}: has dates ${hasAnyDates(av)}, way ${av ? markingMode(av) : 'none'}, marked days ${Object.keys((av && av.days) || {}).length}, weekly rules ${Object.keys((av && av.repeat) || {}).length}, cycles ${Object.keys((av && av.cycle) || {}).length}, next 12 months as others see it: free ${counts.f}, busy ${counts.b}, maybe ${counts.m}, AM free ${counts.a}, PM free ${counts.e}`);
  });
  const scored = scoreRange(members, availability, days, DEFAULT_FILTERS, today);
  const future = Object.values(scored.byDay).filter((s) => !s.past);
  const levels = {}; for (const s of future) levels[s.level] = (levels[s.level] || 0) + 1;
  const allFree = future.filter((s) => s.everyoneFree).length;
  const noneBusy = future.filter((s) => s.busy.length === 0).length;
  console.log(`  days ahead: ${future.length}; everyone free: ${allFree}; nobody busy (free, maybe or half): ${noneBusy}; levels ${JSON.stringify(levels)}`);
}
process.exit(0);
