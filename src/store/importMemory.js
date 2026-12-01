// Which of my days came from importing my phone calendar (see src/lib/reimport.js).
// Kept in my own private area, users/{uid}/private/imported, which only I can read and
// which is never copied to my groups. It only holds dates and status letters, never what
// the events were. Deleted with the rest of my private data when I delete my account.
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase.js';
import { user } from './session.js';

const ref = () => doc(db, 'users', user.value.uid, 'private', 'imported');

/** The record, or an empty one if there isn't one yet or it can't be read (offline). */
export async function loadImported() {
  try {
    const snap = await Promise.race([
      getDoc(ref()),
      new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 6000)),
    ]);
    const days = snap.exists() ? snap.data().days : null;
    return { days: days && typeof days === 'object' ? days : {} };
  } catch {
    return { days: {} };
  }
}

/** Saves the record (whole: it's small and only ever changed from the import sheet). */
export function saveImported(days) {
  return setDoc(ref(), { days: days || {} }).catch((err) => console.error(err));
}
