// Dev helper: gives every emulator user a fake device token, a birthday in
// 7 days and stale dates, so `DRY_RUN=1 node scripts/jobs/run.mjs all` has work to do.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, getDocs, updateDoc, Timestamp } from 'firebase/firestore';
import { addDays } from '../src/lib/dates.js';
import { londonToday } from '../scripts/jobs/messages.mjs';

const env = await initializeTestEnvironment({ projectId: 'demo-get-together', firestore: { host: '127.0.0.1', port: 8080 } });
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const users = await getDocs(collection(db, 'users'));
  const key = addDays(londonToday(), 7).slice(5);
  let n = 0;
  for (const u of users.docs) {
    n += 1;
    await updateDoc(u.ref, {
      fcmTokens: { seed: { token: `fake-token-${u.id}`, ua: 'seed', at: Timestamp.now() } },
      ...(n % 2 ? { birthdayKey: key, birthday: { d: Number(key.slice(3)), m: Number(key.slice(0, 2)) } } : {}),
      datesUpdatedAt: Timestamp.fromMillis(Date.now() - 40 * 86400000),
    });
  }
  console.log(`Seeded ${users.size} user(s).`);
});
await env.cleanup();
