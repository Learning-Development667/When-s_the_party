# Decisions

One line per decision: what was decided and why.

## Phase (a): setup, shell, splash, sign in
- Vite + Preact + signals with plain CSS: smallest fast bundle for mobile, no paid tooling.
- Version lives only in package.json; Vite injects it into the loading screen and Settings so it can never drift.
- Firebase config is read from Firebase Hosting's own `/__/firebase/init.json` (and saved for offline), so Mark never edits a config file.
- Deploys run from GitHub Actions on every push to main, so Mark never needs a command line.
- Sign in uses the site's own address as the auth domain: this is what keeps Apple and Google sign in working on iPhone Safari and the home screen app.
- Pop-up sign in on most devices, full page redirect inside the iPhone home screen app (pop-ups don't work there).
- "One person = one account": Firebase's one-account-per-email setting, plus the app remembers a clashing Apple or Google sign in and links it after you sign in the old way. Providers can also be linked in Settings.
- Apple "Hide My Email" addresses can't be matched automatically, so those users link from Settings instead.
- Passwords need at least 8 characters, and a verification email is sent on sign up (not enforced, to keep first run quick).
- "Forgot password" always shows the same message, so it never reveals whether an email has an account.
- Fonts are converted from the brand TTFs to WOFF2 at build time (same fonts, about a third of the size) with the TTFs kept as a fallback.
- iPhone startup images are generated at build time from brand/splash/loading-screen.png in 16 device sizes, because iOS only shows an exact match.
- The glow starts at 0.1s as BRAND.md says (the reference HTML used 0.2s); everything else matches the reference.
- The loading screen is inline in index.html so it paints before any JavaScript loads; it stays at least 1.8s, then fades over 0.45s.
- One hand-written service worker handles both offline and push, so the Firebase SDK is not loaded in the worker.
- A strict Content Security Policy and other security headers are set in firebase.json.
- Birthday is optional at sign up, to keep first run friendly; it is day and month only everywhere.
- Dark mode is saved on the device (no flash on load) and on the account (follows you between devices).
- robots.txt blocks search engines: this is a private app for invited friends.
