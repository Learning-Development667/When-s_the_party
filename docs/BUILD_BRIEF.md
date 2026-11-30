# The Get Together: build brief

You are building "The Get Together", a premium, fun, party-style shared availability calendar PWA by Mark 1 Apps Ltd. Repo: When-s_the_party.

GIT RULE: Always ONLY work on and push to main. No branches, no pull requests. Commit and push to main after each phase. Bump the version (semver, starting 1.0.0) on every push.

WORKING STYLE: Work on your own, as well as you can. Don't stop to ask questions. When something isn't specified, make the sensible premium choice, keep going, and log it in docs/DECISIONS.md (one line each: what you decided and why). Only stop for something that costs money or can't be undone.

BRAND: Everything is in /brand. Read /brand/BRAND.md first and follow it exactly (colours, fonts, icons, wordmark, animated splash). The 3D icon is for the app icon and loading screen only. All UI is flat. Self-host the fonts from /brand/fonts. Use the provided icon sizes and maskable icons in the web manifest. UK English throughout. No em dashes in any UI text.

STACK (must stay ZERO COST on the Firebase free Spark plan):
- Static PWA on Firebase Hosting, Firebase Auth, Firestore, Firebase Cloud Messaging.
- Do NOT use Cloud Functions or Firebase Storage (both need the paid Blaze plan).
- Images (calendar backgrounds, profile photos): resize and compress in the browser (backgrounds max 1600px WebP under 300KB, profile photos 256px), store as base64 in their own Firestore docs.
- Scheduled jobs (birthday reminders, vote reminders, weekly F1 refresh, "hasn't updated" nudges) run as a GitHub Actions cron workflow using a Firebase service account stored as a repo secret. Never commit keys or secrets. Write exact steps for Mark to create and add that secret.

SIGN IN:
- Sign in with Apple, Google, and email + password (with "Forgot password"). No magic link.
- One person = one account: link providers that share an email.
- Profile: display name, optional photo, birthday (day and month only, never year).
- Write SETUP.md with step-by-step instructions, with full https:// links, for everything Mark must do himself: Firebase project, Apple Services ID, domain verification, key and return URL for Sign in with Apple (he has an Apple Developer account), Google sign-in, the FCM key, GitHub secret and deploy. Write it for a non-developer: very small steps, saying exactly what to click.

FIRST RUN:
- ANIMATED loading screen: rebuild /brand/splash/loading-screen.html exactly (timings in /brand/BRAND.md). The version number comes from the app's version, never hard-coded.
- The login screen explains how to install the PWA (iPhone: Safari > Share > Add to Home Screen; Android: Chrome > Install app). Explain that on iPhone notifications only work once it's installed.
- After first login: a short, skippable first-time tour (show again from Settings).
- Home: "Add calendar" or "Join calendar", plus a list of my calendars and a countdown to the next confirmed party.

CALENDARS AND SECURITY:
- Any user can create as many calendars as they like (a hidden safety cap of 50 lives in the security rules, against abuse on the free plan). They can join unlimited calendars by invite. A limit may come back later as part of a free and paid version.
- Calendars are completely isolated. Only members can read or write anything in a calendar. Write Firestore security rules, plus rules unit tests run in the emulator, that prove a non-member can read nothing.
- Invite by link and QR code using a random token. Only the current token works. Admins can reset it.
- Creator is admin. Admins can make other members admin, remove members, reset the invite, rename the calendar, and set its background (upload or take a photo).
- Support built-in backgrounds stored in /brand/backgrounds/. The calendar "When's the Party" will use /brand/backgrounds/whens-the-party.webp, which Mark will add later. Until then use a brand gradient placeholder, and let an admin choose a built-in background from settings.

AVAILABILITY:
- Users mark the dates they are NOT available: Busy, Maybe, or Evening only free. Never store or show reasons.
- Quick entry: tap a day, drag-select a range, and repeating busy days (e.g. every Tuesday).
- Score per day = free 1, maybe 0.5, busy 0. Evening only counts as free when the "Evening" filter is on, otherwise as maybe.
- Members who haven't added any dates are counted as free, but labelled "hasn't added any dates yet". Show "Based on X of Y members" on recommendations.
- Colours: everyone free = glowing mint; 80%+ = green; 60 to 79% = amber; under 60% = grey (not recommended). Never rely on colour alone: also show a small indicator or the percentage.
- YEAR VIEW, not monthly: a rolling 12 months from this month, as scrollable mini-months on one screen, with pinch or tap to zoom into a month.
- Under the calendar: "Best months" (ranked) and "Top 5 best dates".
- Filters: weekends only, date range, evening, and "must-have people" (only days where the chosen people are free).
- Tap a date to see Free, Maybe and Busy lists of names and photos.

OVERLAYS (each one can be toggled per user, shown as small markers on the calendar):
- F1 race weekends from https://api.jolpi.ca/ergast/f1/current.json, refreshed weekly by the GitHub Action into Firestore.
- All UK bank holidays (all nations, labelled) from https://www.gov.uk/bank-holidays.json.
- Computed in the app: Christmas Day, Boxing Day, New Year's Eve, Easter Sunday, Mothering Sunday (UK, 3 weeks before Easter), Father's Day (3rd Sunday of June).
- Members' birthdays (name and cake marker).
- No school holidays.

PARTIES:
- Any member can nominate a party: title, date picked from the best dates (or any date), time, place, and a details text box.
- Votes: Going, Maybe, Can't, with a vote deadline. Live counts and names.
- Organiser or admin can confirm it. Confirming triggers a celebration (confetti and haptic), "Add to my calendar" (.ics download), and "Share to WhatsApp" with a prefilled message and link.

NOTIFICATIONS (FCM, each type can be switched on or off in Settings):
- New party nominated, vote closing in 24 hours, party confirmed.
- Birthday reminder 7 days before, sent only to people who share a calendar with that person.
- A gentle nudge to members who haven't updated their dates in 30 days.

SETTINGS: profile, photo, birthday, notifications, overlays, dark mode (default follows the phone), replay tour, privacy policy (Mark 1 Apps Ltd, with the contact email left as a clear placeholder), version number, sign out, and "Delete my account". Deleting removes all my data and memberships. If I'm the only admin of a calendar, I must hand over admin or delete the calendar first.

PREMIUM FEEL: smooth animations, haptics where supported (navigator.vibrate; skip quietly on iPhone), skeleton loaders, empty states with personality, works offline for viewing, fast on mobile. Mobile first, and good on desktop too.

HOW TO WORK:
1. First, write your plan (phases, data model, security rules design) to docs/PLAN.md. Then start building straight away.
2. Phases: (a) project setup, PWA shell, brand, animated splash, auth; (b) calendars, invites, security rules and tests; (c) availability entry and year view with scoring; (d) recommendations and filters; (e) overlays and birthdays; (f) parties and votes; (g) notifications and GitHub Action; (h) settings, delete account, tour, polish.
3. Commit and push to main after each phase, with the version bumped. Keep going through all phases without waiting.
4. Keep docs/PROGRESS.md up to date: what's done, what's next, and a "Mark needs to do" list.
5. Before saying it's ready to launch, run a full independent review with a fresh reviewer agent covering security rules, privacy, iPhone PWA behaviour, accessibility and cost (must stay free). Fix what it finds and list anything left in docs/PROGRESS.md.
6. Finish with a short summary for Mark in plain English: what's built, how to see it, and his to-do list.


---

## Changes agreed after the first build (28 November 2026)

These came from Mark after reviewing v1.8.0. Where they differ from the brief above, these win.

1. **Everyone gets their own Get Together.** The first time someone signs in, a blank calendar is made for them ("Mark's Get Together"). It is theirs to rename, decorate and invite people to. They can join as many other calendars as they like by invite. Mark's own one is renamed "When's the Party", and he sends that invite link to everyone.
2. **There is no calendar limit.** A hidden cap of 50 stays in the security rules only as a safety net against abuse on the free plan. "Add another" is a small link, not a headline button.
3. **Dates are per person, and parties make you busy everywhere.** You mark your dates once and they show in every calendar you are in. If you are Going to a confirmed party in one calendar, your other calendars show that day as Busy (Maybe shows as Maybe). They never see which party or which calendar.
4. **Import busy days from your own calendar: coming soon, with the store apps.** (Updated later the same day.) Importing must work for iPhone and Android alike and be done entirely by the user, with nothing for Mark to set up. A website can't do that, so it is shown as "Coming soon" until the app is on the App Store and Google Play, where it reads the phone's own calendar after the user taps Allow. Only busy times are ever read. Diary details (titles, places, people, notes) are never read, stored or shown. This is stated in the privacy policy.
5. **Get the app onto the App Store and Google Play as soon as possible.** See STORE.md.
