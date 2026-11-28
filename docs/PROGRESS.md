# Progress

Current version: see `package.json` (shown on the loading screen and in Settings).

## Done
- Brand kit and animated loading screen reference (brand/)
- Plan: docs/PLAN.md
- Phase (a) v1.0.0: project setup, PWA shell (manifest, icons, offline service worker), brand styles and fonts, animated loading screen, sign in (Apple, Google, email and password, forgot password, account linking), profile (name, photo, birthday), light and dark mode, privacy policy, deploy workflow
- Phase (b) v1.1.0: calendars (create up to 3, join by invite link or QR), home screen with countdown, people list, admin tools (make admin, remove, rename, background, reset invite), leave, hand over and delete, full Firestore security rules with 64 emulator tests proving non-members can read nothing
- Phase (c) v1.2.0: "My dates" entry (tap, press-and-drag ranges, repeat weekly), Busy / Maybe / Evening only, rolling 12 month year view with tap and pinch zoom, scoring and colour bands with shapes and percentages, day sheet with Free / Maybe / Busy lists
- Phase (d) v1.3.0: "Top 5 best dates" and "Best months" under the calendar, filters (weekends only, date range, evening, must-have people), "Based on X of Y members"
- Phase (e) v1.4.0: calendar layers with per-person switches: F1 race weekends, UK bank holidays (all nations, labelled), special days (Christmas, Boxing Day, New Year's Eve, Easter, Mothering Sunday, Father's Day) and members' birthdays
- Phase (f) v1.5.0: parties (nominate with best-date suggestions, time, place, details), Going / Maybe / Can't votes with a deadline and live names, confirm with confetti and haptics, "Add to my calendar" (.ics), "Share to WhatsApp", party rings on the calendar, home countdown
- Phase (g) v1.6.0: push notifications (new party, vote closing in 24 hours, party confirmed, birthday in 7 days, 30 day nudge) each with its own switch, sent by a GitHub Actions cron job that also refreshes F1 and bank holiday data weekly
- Phase (h) v1.7.0: full Settings (profile, photo, birthday, notifications, layers, dark mode, sign in methods, replay tour, install help, privacy policy, version, sign out), Delete my account (with the "only admin" safeguard), first-time tour, accessibility and offline polish, SETUP.md

## Next
- Independent review (security rules, privacy, iPhone PWA behaviour, accessibility, cost) and fixes

## Mark needs to do
1. Follow SETUP.md from top to bottom (about an hour, no command line): https://github.com/Learning-Development667/When-s_the_party/blob/main/SETUP.md
2. Add the "When's the Party" background picture (SETUP.md, Part 12). Until then that calendar shows the brand gradient.
3. Add your contact email to the privacy policy (SETUP.md, Part 12). It currently shows a clear placeholder.
4. Try the app on a real iPhone and a real Android phone using the checklist in SETUP.md, Part 11. Sign in with Apple, Google and push notifications can only be fully tested on the live site.
