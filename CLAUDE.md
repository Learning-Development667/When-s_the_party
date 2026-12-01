# The Get Together: rules for every session

- Read docs/BUILD_BRIEF.md (the full spec) and brand/BRAND.md before any work.
- Always ONLY work on and push to main. No branches, no pull requests.
- Bump the version (semver) on every push. The version shows on the loading screen and in Settings, always read from one source.
- Must stay free: Firebase Spark plan only. No Cloud Functions, no Firebase Storage, no paid APIs.
- Never commit keys, secrets or service account files.
- UK English. No em dashes anywhere in UI text.
- Don't stop to ask questions: make the sensible premium choice and log it in docs/DECISIONS.md.
- Keep docs/PROGRESS.md current, including a "Mark needs to do" list in plain English.
- Mark is not a developer: any instructions for him must be tiny steps with full https:// links.
- Mark's accounts (don't ask him to create these): Apple Developer Programme, and a Google Play Console organisation account for Mark 1 Apps Ltd with its D-U-N-S number. The D-U-N-S number itself is on record in both consoles; never commit it.
- Beta test on the way to launch: before calling a batch of changes finished, run the saved beta-test workflow (.claude/workflows/beta-test.js, args { round: N }, next N after the last one in docs/BETA_ROUNDS.md) so different tester personas use the app each time. A judge reproduces every finding; fix what's confirmed and log the round in docs/BETA_ROUNDS.md.
