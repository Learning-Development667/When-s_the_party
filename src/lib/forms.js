// Form checks that say which box a problem is about, so the message can be tied to
// that box (aria-invalid and aria-describedby) and the cursor put straight back in it.

/** Checks the sign in or create account form before anything is sent. */
export function loginProblem(mode, email, password) {
  if (!String(email || '').trim()) return { field: 'email', text: 'Enter your email address.' };
  if (!password) return { field: 'password', text: 'Enter your password.' };
  if (mode === 'signup' && password.length < 8) return { field: 'password', text: 'Please choose a password with at least 8 characters.' };
  return null;
}

const EMAIL_CODES = ['auth/invalid-email', 'auth/missing-email', 'auth/email-already-in-use'];
const PASSWORD_CODES = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/missing-password', 'auth/weak-password', 'auth/invalid-login-credentials'];

/**
 * Which box a sign in error from Firebase belongs to. Wrong details go to the
 * password (the email is usually right); a bad email goes to the email. Anything
 * else (no connection, too many tries) isn't about either box: null.
 */
export function authErrorField(err) {
  const code = (err && err.code) || '';
  if (EMAIL_CODES.includes(code)) return 'email';
  if (PASSWORD_CODES.includes(code)) return 'password';
  return null;
}

/** The id of the box a party form problem is about. */
export const PARTY_FIELDS = { title: 'np-title', date: 'np-date', deadline: 'np-deadline' };

/**
 * Has the form been changed since it opened? start is { name, day, month } as first shown;
 * a new or removed photo (photo !== undefined) always counts.
 */
export function profileFormDirty({ name, day, month, photo }, start) {
  if ((name || '').trim() !== ((start && start.name) || '').trim()) return true;
  if ((day || '') !== ((start && start.day) || '') || (month || '') !== ((start && start.month) || '')) return true;
  return photo !== undefined;
}
