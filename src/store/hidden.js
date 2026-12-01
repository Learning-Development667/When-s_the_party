// The people I've hidden: kept on my account (users/{me}/private/hidden), so it follows me to
// every phone I sign in on. What hiding does is described in src/lib/hiddenList.js.
import { effect } from '@preact/signals';
import { collection, deleteDoc, doc, getDocs, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase.js';
import { user } from './session.js';
import { settle } from '../lib/settle.js';
import { hiddenUids, withHidden, withoutHidden } from '../lib/hiddenList.js';

let stop = null;
export function startHidden() {
  effect(() => {
    if (stop) { stop(); stop = null; }
    const u = user.value;
    if (!u) { hiddenUids.value = []; return; }
    stop = onSnapshot(doc(db, 'users', u.uid, 'private', 'hidden'), (snap) => {
      const list = snap.exists() && Array.isArray(snap.data().uids) ? snap.data().uids.filter((x) => typeof x === 'string') : [];
      hiddenUids.value = list;
    }, () => {});
  });
}

const save = (list) => settle(setDoc(doc(db, 'users', user.value.uid, 'private', 'hidden'), { uids: list }));

/** Hides someone. Resolves 'saved' or 'queued' (no signal: it saves itself later). */
export async function hidePerson(uid) {
  const me = user.value.uid;
  const list = withHidden(hiddenUids.peek(), uid, me);
  hiddenUids.value = list;
  const saved = await save(list);
  // Any invite of theirs already waiting for me goes (new ones are refused by the rules).
  dropInvitesFrom(uid).catch(() => {});
  return saved;
}

/** Shows someone again. */
export function showPerson(uid) {
  const list = withoutHidden(hiddenUids.peek(), uid);
  hiddenUids.value = list;
  return save(list);
}

async function dropInvitesFrom(uid) {
  const u = user.value;
  const qs = [query(collection(db, 'directInvites'), where('toUid', '==', u.uid), where('fromUid', '==', uid))];
  if (u.email && u.emailVerified) qs.push(query(collection(db, 'directInvites'), where('toEmail', '==', u.email.trim().toLowerCase()), where('fromUid', '==', uid)));
  await Promise.all(qs.map(async (q) => {
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
  }));
}
