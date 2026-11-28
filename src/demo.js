// Test builds only. Lets the iPhone simulator check sign in without typing,
// by opening a link like /?demo=mark. It is compiled in only when the build sets
// VITE_DEMO_SIGNIN=1, and it only ever talks to the local test emulators, never
// to the real app.
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth, useEmulators } from './firebase.js';

export async function demoSignIn() {
  if (!useEmulators) return;
  const q = new URLSearchParams(location.search);
  const who = q.get('demo');
  if (!who || !/^[a-z]{2,20}$/.test(who)) return;
  q.delete('demo');
  history.replaceState({}, '', location.pathname + (q.toString() ? `?${q}` : ''));
  try { await signInWithEmailAndPassword(auth, `${who}@devices.test`, 'devices-demo'); }
  catch (err) { console.warn('Demo sign in failed', err && err.code); }
}
