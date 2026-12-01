// Words for confirming it's you inside the app (Delete my account), as opposed to the sign in
// page: there's no "Forgot password" button or "Create an account instead" here (beta round 4).

export const WRONG_PASSWORD_TEXT = 'That password isn\'t right. Try again.';

/** The message for a password that didn't confirm, or '' when the usual wording fits. */
export function passwordConfirmError(err) {
  const code = (err && err.code) || '';
  return ['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials'].includes(code) ? WRONG_PASSWORD_TEXT : '';
}
