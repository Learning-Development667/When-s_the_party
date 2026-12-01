// Part of the weekly sweep: data left by accounts whose sign in no longer exists (beta round 5).
//
// Deleting an account on one device left another device signed in for up to an hour, and that
// device could save a new profile and a new group under the deleted account. Nobody can ever sign
// in to that account again to delete it, so the sweep does: anything under users/{uid} whose
// Firebase sign in has gone, and the groups they ran with nobody else in. Their memberships of
// other groups are then removed by the rest of the sweep (it treats a missing users doc as gone).
//
// Only counts are ever logged: the repository, and so its logs, are public.

/**
 * A safety catch: if most accounts look gone, something is wrong (the job is pointed at the
 * wrong project, or Firebase is having a bad day), so nothing is deleted.
 */
export function tooManyGone(gone, total) {
  return gone > 3 && gone * 2 > total;
}

/** A group with nobody in it but this person (or nobody at all). */
export function soloGroup(memberIds, uid) {
  return memberIds.every((id) => id === uid);
}

/** Which of these uids have no Firebase sign in. Asks 100 at a time (Firebase's limit). */
export async function missingSignIns(auth, uids) {
  const gone = [];
  for (let i = 0; i < uids.length; i += 100) {
    const res = await auth.getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
    for (const id of res.notFound) if (id && typeof id.uid === 'string') gone.push(id.uid);
  }
  return gone;
}

/**
 * Removes users docs (with their private data and owner slots) whose sign in has gone, and the
 * groups they ran alone. Groups they ran with other people in are left, as the rest of the
 * sweep does, for a person to sort out. Returns { accounts, groups } counts.
 */
export async function sweepGoneAccounts(db, auth, { log = console.log } = {}) {
  const users = await db.collection('users').select('calendarIds').get();
  const ids = users.docs.map((d) => d.id);
  let gone;
  try { gone = await missingSignIns(auth, ids); }
  catch (err) { log(`Sweep: couldn't check sign ins (${err.code || 'error'}), skipped.`); return { accounts: 0, groups: 0 }; }
  if (tooManyGone(gone.length, ids.length)) {
    log(`Sweep: ${gone.length} of ${ids.length} accounts have no sign in, which looks wrong. Nothing removed.`);
    return { accounts: 0, groups: 0 };
  }
  let accounts = 0;
  let groups = 0;
  for (const uid of gone) {
    const owned = await db.collection(`users/${uid}/owned`).get();
    const userSnap = await db.doc(`users/${uid}`).get();
    const listed = (userSnap.exists && userSnap.get('calendarIds')) || [];
    const calIds = new Set([...owned.docs.map((s) => s.get('calId')), ...listed].filter((v) => typeof v === 'string' && v && !v.includes('/')));
    for (const calId of calIds) {
      const cal = await db.doc(`calendars/${calId}`).get();
      if (!cal.exists || cal.get('ownerId') !== uid) continue;
      const members = await db.collection(`calendars/${calId}/members`).select().get();
      if (!soloGroup(members.docs.map((m) => m.id), uid)) continue;
      const token = cal.get('inviteToken');
      // The invite is kept as a "revoked" marker so its token can never be reused.
      if (typeof token === 'string' && token && !token.includes('/')) await db.doc(`invites/${token}`).set({ calId, revoked: true });
      await db.recursiveDelete(cal.ref);
      groups += 1;
    }
    await db.recursiveDelete(db.doc(`users/${uid}`));
    accounts += 1;
  }
  if (accounts) log(`Sweep: removed ${accounts} account(s) with no sign in, and ${groups} group(s) only they were in.`);
  return { accounts, groups };
}
