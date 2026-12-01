// What the app does at start about a sign in that left the page for Apple or Google and has
// just come back (the website on an iPhone, or the home screen app).
//
// The store apps never leave the page to sign in: they use the phone's own sign in sheets, and
// their Firebase Auth is built without the web's redirect helper. Asking it for a redirect
// result there throws auth/argument-error, which the sign in page showed as a red "Something
// went wrong" before anyone had touched anything (beta round 5). So the store apps skip it.

/** The error Firebase gives when there is no redirect helper (the store apps). */
const NO_REDIRECT_HELPER = 'auth/argument-error';

/**
 * native: running as a store app. pending: the provider a full page sign in left for (or null).
 * getResult: Firebase's getRedirectResult, bound. signedIn: () => is someone signed in now.
 * Resolves null when there's nothing to say, { show: error } for the sign in page to show as
 * it is, or { handle: error } for an error from Apple or Google to go through the usual handling.
 */
export async function redirectOutcome({ native, pending = null, getResult, signedIn = () => false }) {
  if (native) return null;
  try {
    const res = await getResult();
    if (res || !pending || signedIn()) return null;
    // Left for Apple or Google but came back with no answer: say so, rather than quietly
    // showing the sign in page again (which feels like a loop).
    const e = new Error('The sign in page came back without an answer.');
    e.code = 'gt/redirect-lost';
    e.gtProvider = pending;
    return { show: e };
  } catch (err) {
    if (err && err.code === NO_REDIRECT_HELPER && !pending) return null;
    if (err && pending) err.gtProvider = pending;
    return { handle: err };
  }
}
