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
- Beta testing is finished: five rounds ran up to v1.12.70 and Mark decided (2 Dec 2026) that's enough for an app this size. Don't run the beta-test workflow (.claude/workflows/beta-test.js) unless Mark asks. Before pushing a batch of changes, still run the unit tests, the rules tests and the build.
