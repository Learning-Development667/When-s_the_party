// Where Sign in with Apple is offered.
//
// The website uses Apple's own sign in code and the iPhone app uses the iPhone's own Apple
// sheet; both work. The Android app could only use Firebase's own Apple route, the one that
// failed with "invalid_client" on the website, and Apple's own code can't open its window
// inside the Android app. Google Play doesn't ask for Sign in with Apple, so the Android app
// leaves out Continue with Apple, Link Apple and Confirm with Apple (beta round 5). Anyone who
// signed up with Apple can still use their account there once Google is linked to it.

/** platform: 'ios' | 'android' | 'web' (nativePlatform). */
export const appleOffered = (platform) => platform !== 'android';

/**
 * Deleting an Apple account where Apple isn't offered: Apple can't be asked to forget the app,
 * so the account is deleted without it (as "Delete without Apple" does), with the steps to
 * remove the app from the Apple ID by hand.
 */
export const deleteWithoutApple = (platform, methods = []) => !appleOffered(platform) && methods.includes('apple.com');

/** Thrown if something still asks for Apple where it isn't offered. */
export function appleNotHere() {
  const e = new Error('Sign in with Apple isn\'t available in the Android app. Please use Google or your email and password.');
  e.userMessage = e.message;
  e.code = 'gt/apple-not-here';
  return e;
}
