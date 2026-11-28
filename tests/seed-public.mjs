// Dev helper: puts sample F1 and bank holiday data into the local emulator.
// Usage (emulators running): node tests/seed-public.mjs
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

const env = await initializeTestEnvironment({ projectId: 'demo-get-together', firestore: { host: '127.0.0.1', port: 8080 } });
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'public/f1'), { races: [
    { n: 'Abu Dhabi Grand Prix', s: '2026-12-04', e: '2026-12-06', c: 'Yas Marina Circuit' },
    { n: 'Australian Grand Prix', s: '2027-03-05', e: '2027-03-07', c: 'Albert Park' },
    { n: 'Monaco Grand Prix', s: '2027-06-04', e: '2027-06-06', c: 'Circuit de Monaco' },
    { n: 'British Grand Prix', s: '2027-07-02', e: '2027-07-04', c: 'Silverstone Circuit' },
  ] });
  await setDoc(doc(db, 'public/bankHolidays'), { days: [
    { d: '2026-11-30', t: 'St Andrew’s Day', v: ['scotland'] },
    { d: '2026-12-25', t: 'Christmas Day', v: ['england-and-wales', 'scotland', 'northern-ireland'] },
    { d: '2026-12-28', t: 'Boxing Day', v: ['england-and-wales', 'scotland', 'northern-ireland'] },
    { d: '2027-01-01', t: 'New Year’s Day', v: ['england-and-wales', 'scotland', 'northern-ireland'] },
    { d: '2027-01-04', t: '2nd January', v: ['scotland'] },
    { d: '2027-03-17', t: 'St Patrick’s Day', v: ['northern-ireland'] },
    { d: '2027-03-26', t: 'Good Friday', v: ['england-and-wales', 'scotland', 'northern-ireland'] },
    { d: '2027-03-29', t: 'Easter Monday', v: ['england-and-wales', 'northern-ireland'] },
    { d: '2027-05-03', t: 'Early May bank holiday', v: ['england-and-wales', 'scotland', 'northern-ireland'] },
    { d: '2027-05-31', t: 'Spring bank holiday', v: ['england-and-wales', 'scotland', 'northern-ireland'] },
    { d: '2027-08-30', t: 'Summer bank holiday', v: ['england-and-wales', 'northern-ireland'] },
  ] });
});
await env.cleanup();
console.log('Seeded public/f1 and public/bankHolidays');
