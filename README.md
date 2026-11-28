# The Get Together

A shared availability calendar PWA by Mark 1 Apps Ltd. Find the date. Throw the party.

Everyone marks when they're busy, the calendar glows on the days that work, and the group nominates, votes on and confirms the party.

## Start here

- **Mark:** follow [SETUP.md](SETUP.md) to put the app live. No command line needed.
- **Store apps:** [STORE.md](STORE.md) covers getting onto the App Store and Google Play.
- What's built and what's left: [docs/PROGRESS.md](docs/PROGRESS.md)
- The brief: [docs/BUILD_BRIEF.md](docs/BUILD_BRIEF.md)
- The plan, data model and security design: [docs/PLAN.md](docs/PLAN.md)
- Every decision made along the way: [docs/DECISIONS.md](docs/DECISIONS.md)
- Brand kit and design rules: [brand/BRAND.md](brand/BRAND.md)

## How it works

| Piece | What it is |
|---|---|
| App | Vite + Preact, plain CSS, in `src/` |
| Hosting, sign in, data, push | Firebase Hosting, Auth, Firestore and Cloud Messaging (free Spark plan) |
| Security | `firestore.rules`, proved by emulator tests in `tests/rules` |
| Scheduled jobs | `scripts/jobs`, run by `.github/workflows/scheduled.yml` (no Cloud Functions) |
| Deploy | `.github/workflows/deploy.yml`, on every push to `main` |
| Store apps | Capacitor shells in `android/` and `ios/`, the busy-only calendar plugin in `native/busy-calendar`, compiled by `.github/workflows/native.yml` |

The version number lives only in `package.json`. It is shown on the loading screen and in Settings.

## For developers

```
npm install
npm run dev:emulators   # Auth and Firestore emulators (needs Java)
npm run dev             # the app on http://127.0.0.1:5173, using the emulators
npm test                # unit tests
npm run test:rules      # security rules tests (starts its own emulator)
npm run build           # production build in dist/
```

Sample layer data for the emulator: `node tests/seed-public.mjs`. Dry run of the scheduled jobs against the emulator: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 DRY_RUN=1 VERBOSE=1 node scripts/jobs/run.mjs all`.

Work on `main` only, and bump the version on every push.
