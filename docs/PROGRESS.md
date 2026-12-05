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
- Independent review v1.8.0: a fresh reviewer checked security rules, privacy, iPhone PWA behaviour, accessibility and cost. No critical issues; 3 high, 16 medium and 15 low findings. All high and medium findings are fixed or handled as listed below, and the rules tests grew from 64 to 73.
- Changes after Mark's review v1.9.0: everyone gets their own blank Get Together on first sign in; new Home ("My Get Together" and "Calendars I've joined"); going to a confirmed party shows as Busy in your other calendars without saying why; import busy days from a calendar file (busy only, read on the device, never uploaded); privacy policy updated
- Mark 1 Apps logo on the loading screen v1.11.3: traced from Mark's artwork into a crisp white version for the dark screen (plus a navy version for light backgrounds), sized to fit every phone without touching the loading bar
- Store app foundation v1.11.0: iPhone and Android app projects (Capacitor) around the existing app, a native plugin that reads busy times only from the phone's calendar, native Google and Apple sign in, native push, store icons and launch screens, and a GitHub workflow that compiles both apps. Calendar import is "Coming soon" on the website and real in the store apps. See STORE.md

## Tests
- 70 unit tests (dates, scoring, overlays, calendar files, calendar import, notification wording): `npm test`
- 74 security rules tests in the Firestore emulator: `npm run test:rules`
- Both run on GitHub before every deploy.

## Left over from the review
These could not be fixed or fully checked without the live site and real phones. None of them stops launch.
1. **Needs a real iPhone:** Sign in with Apple and Google (including inside the home screen app), push notifications arriving, press-and-drag and pinch on the calendar, the startup image, and "Add to my calendar". If "Add to my calendar" doesn't offer Calendar, "Use Google Calendar instead" sits right under it.
2. **Needs the live site:** that the "Firebase Admin" role is enough for the deploy (SETUP.md has the fallback), and that the security headers don't interfere with Firebase's sign in pages (they are written to skip them).
3. **Accepted for now:** an owner can hand a calendar to another member without asking them first. They can hand it on or delete it.
4. **Accepted for now:** the reminders job and the deploy use the same key. A second, narrower key would be tidier but adds setup steps.
5. **Not added:** Firebase App Check (an extra anti-abuse layer). Worth adding if the app is ever opened to the public.
6. **Screen readers:** the year view is summarised per month ("N days when everyone is free") and each day is read out once you zoom in. The "Top 5 best dates" list is fully readable. A richer year summary would be a nice later improvement.
7. **Old parties:** parties older than six months are no longer loaded, but are not yet deleted.

## Store apps: what is and isn't proven
- Proven: the web app still passes every test, the import's day-sorting rules are unit tested, and **both the Android and the iPhone app compile on GitHub** (the "Store apps" workflow), including the calendar plugin. The Android run also produces a test build file.
- Not proven: anything that needs a real phone. Calendar import, Google and Apple sign in and push in the store apps have never run on a device.
- Not built: signing, upload to TestFlight and Google Play, store listings and screenshots. These wait on the accounts in STORE.md.

## Decisions waiting for Mark
- Colour scheme and UI rethink: parked (4 Dec). Mark didn't like the options shown. He'd like a rethink away from long scrolling lists when he's ready; not to be restarted without him.
- None right now. (Calendar limit: removed on 30 Nov at Mark's request; a hidden cap of 50 stays. Could come back as part of a free and paid version.)

## User group test (30 Nov, v1.12.56 to v1.12.58)
- New standing check: agents act as real groups (set up calendars, fill in dates the way people do, suggest and confirm parties) and judge whether the answers make sense, then a judge reproduces each finding. Run it before calling any batch of changes finished. Scripts: scratchpad hunt/ folders; the realistic cases now live in tests/unit/scoring.test.js ("real groups") and tests/unit/parties.test.js.
- First run: 26 confirmed problems, all fixed in v1.12.56 to v1.12.58 (see DECISIONS.md). The biggest: the phone calendar never finished in the store apps, and best dates were ranked badly.
- Not yet tested by the agents: a real phone (calendar import, What's on, push), the reminder job end to end, two phones editing at once, groups of 20+, screen readers and dark mode.

## Public TestFlight link (30 Nov)
- https://testflight.apple.com/join/s6yyDFcr (switched on by the TestFlight public link workflow once Apple approved build 1.12.20). Newer builds go to the Public group and review automatically.

## Agent review: what's left (1 Dec, v1.12.60)
- All 84 open points from the reviews and the user group test are done (57 fixed in v1.12.60, 27 already done). See DECISIONS.md.
- Beta round 1 (1 Dec): 22 problems confirmed, all fixed in v1.12.62 (one only partly: on the smallest iPhone, days are 42px, as 44px won't fit seven across).
- Beta round 2 (1 Dec): 28 problems confirmed, all fixed in v1.12.65. One needs a real iPhone: declined calendar invitations are now left out on iPhone (Swift change, compiled only by the store build). Next: round 3.
- Beta round 3 (1 Dec): 27 problems confirmed, all fixed in v1.12.67 (the Android camera needs a real phone check). Highlights: signing out offline now warns before unsent dates are lost; two devices can no longer undo each other's renames, switches or marking way; joining from a party link loads at once; friends abroad see the same best date; deleting an account now tells Apple. Next: rounds 4 and 5, then one combined fix.
- Phone calendar import fixed (5 Dec, v1.12.72): information calendars (holidays, birthdays, fixtures, shared calendars) no longer leave you busy every day. Switch a calendar off and the days it brought in are offered for clearing; all-day events shown as free start switched off.
- Beta rounds 4 and 5 (1 Dec): 52 problems confirmed, all fixed in v1.12.70. Highlights: a shift rota on all seven days now saves (it was refused by the server); invite names and party dates can't be faked; a deleted account can't come back on another device; replying to a party no longer counts as adding dates; Report and Hide a person (an Apple rule); no Apple sign in on Android; all-day trips shown as free come in from the phone calendar. Beta testing finished here (Mark, 2 Dec): no round 6.
- New native code in v1.12.60 ("Add to my calendar" opens the phone's own screen): needs checking on a real iPhone and Android phone.

## Release rhythm (Mark, 29 Nov)
- Store releases once a day at 17:37 UTC (daily-release.yml) when the version has changed; release now = run that workflow by hand. While Mark is fault finding (he says when), release after each batch of fixes. 1 Dec: Mark says the app isn't a priority and is happy to wait for Apple, so no extra builds after each batch; the daily 17:37 release carries them (extra builds were filling Apple's beta review queue: "Submission limit has been reached" since 1.12.57). iPhone builds need Xcode 27.1+ (iPhone Duo).

## IDEA QUEUED (Mark, 29 Nov): optional calendars
- F1 is optional now. Later: other optional calendars people can switch on, such as a football team's fixtures.

## IDEA QUEUED (Mark, 29 Nov): choose your region
- Pick a region at sign up (default from the phone's language/region): England and Wales, Scotland, Northern Ireland, Ireland, USA, Canada, Australia, New Zealand, South Africa. Bank holidays then come from GOV.UK (UK, already used) or the free Nager.Date public holidays API (no key), fetched by the weekly GitHub job into Firestore, so still free. Do after the store review is submitted; updates go out automatically.

## NEXT: get through the store steps (Mark's priority, 29 Nov 2026)
Mark's step-by-step checklist (artifact, mirrors the steps below): https://claude.ai/artifact/Cbctu57kmR9NziKLvNhexu
Status 29 Nov 11:10: GOOGLE PLAY OPEN TESTING IN REVIEW (1.12.18, version code 1012018, uploaded automatically by the pipeline; all app content declarations done; listing graphics in docs/store-listing). Review account for Google and Apple: review@mark1apps.co.uk (password in Mark's store checklist, not committed). NEXT: TestFlight internal group, then a public TestFlight link (guide Parts 8 and 9). FIRST TESTFLIGHT UPLOAD SUCCEEDED (v1.12.10 build 101, run 46248128956). A and B DONE (check-appstore workflow passed: key accepted, app record exists). C PARKED: Safari on Mark's Mac auto-signs Apple sites in with his personal Apple Account (markbrown667), which is not on the team; use Chrome signed in as mark@mark1apps.co.uk (the Account Holder) for developer.apple.com. Make a NEW APNs key (old .p8 files deleted). Not needed for TestFlight builds, only for iPhone notifications. D to F (Google) not started.
Mark is doing these (instructions given in chat, mirror of STORE.md with two changes):
- A. Create the app in App Store Connect (bundle uk.co.mark1apps.gettogether, SKU gettogether).
- B. App Store Connect API key with **Admin** access (so CI can manage signing itself), then GitHub secrets APP_STORE_KEY_ID, APP_STORE_ISSUER_ID, APP_STORE_PRIVATE_KEY (whole .p8 text).
- C. APNs: reuse the existing team-scoped "Daybook push" key 86KKD7KP2T if Mark still has its .p8 (else make one), upload to Firebase Cloud Messaging with Team ID A392BQGV4Z.
- D. Create the app in Google Play Console (English UK, App, Free).
- E. Enable the Google Play Android Developer API on project the-get-together-74db2 and invite the existing firebase-adminsdk service account in Play Console (Release apps to testing tracks), so the FIREBASE_SERVICE_ACCOUNT secret can upload builds.
- F. Google requires the first .aab to be uploaded by hand (Internal testing); later ones go up automatically.
- Mac: no separate Mac app. In App Store Connect, Pricing and Availability, keep "iPhone and iPad Apps on Apple Silicon Macs" ticked; Intel Macs use the website (Safari, File, Add to Dock). See DECISIONS.md.
Claude builds next:
1. BUILT (v1.12.10): .github/workflows/ios-release.yml "iPhone to TestFlight" (manual run). Signing done by scripts/jobs/ios-signing.mjs through the App Store Connect API. Was planned as: build web, cap sync ios, xcodebuild archive with automatic signing using the App Store Connect key (-allowProvisioningUpdates -authenticationKey*), export .ipa, upload to TestFlight (altool / App Store Connect API). Version from package.json; build number from the run number.
2. BUILT (v1.12.12): .github/workflows/android-release.yml "Android to Google Play". Was planned as: signed .aab. Upload key: generate once in CI and keep it somewhere only CI can read (e.g. a Firestore doc that the rules deny to every client, read with FIREBASE_SERVICE_ACCOUNT), so Mark never handles a keystore. First .aab as a run artifact for Mark's one hand upload; then upload to the internal track with the Play Developer API.
3. Update STORE.md (Admin key, reused APNs key, Play steps D to F) and the website's "Coming soon" to "Get the app" once both are live.

## v1.12.1 to v1.12.4: the agent review's fix list
- Sign in: problems shown under the buttons in plain words, Create account first for new people, quicker loading screen, Try again fixed.
- Pop-ups: Back closes them, typed text is protected, simpler feedback panel.
- Groups: labelled Invite with WhatsApp, Get started steps, Best dates first with honest people-first numbers.
- Camera: Retake / Use photo, focus, Remove photo. Accessibility: animations stop, visible focus, focus kept clear of bars; axe-core clean on the main screens in both themes.
- Still to do: a real-phone VoiceOver / TalkBack check; optional second agent review to confirm the fixes.

## v1.12.0
- My dates is its own screen, from the home page; groups show everyone's view only. Includes the review's marking fixes (instant saving, Undo, switch warning, half-day explanation, room on small phones, contrast).
- Agent review (10 agents) done: report https://claude.ai/artifact/FLer2ipoC4sBTxWf8ekevq, data in docs/reviews/2026-11-28-agent-review.json. Next: the rest of its fix list (sign in errors visible, Create account first, labelled Invite button, honest best-date numbers moved up, Back gesture, outside-tap not discarding typing, camera Retake, remaining WCAG items).
- In-app invites, 2027 F1 races, feedback button.

## v1.11.31
- Repeating patterns ("3 weeks in 4", start date of your choice), month notes naming every marker, green free days, My dates first, in-app camera, photo memory fix, Saved on rename, cake on birthdays. Leaflet reworded with Coming soon.
- Apple sign in confirmed working. Google confirmed on Android.

## v1.11.25
- Apple sign in on the website switched to Apple's own sign in code (no private key step, no grey Firebase page). CONFIRMED WORKING by Mark on his iPhone (28 Nov 2026).
- Sign in page: lively hero, hopping week, welcome heading.
- To do: SETUP.md Part 5c needs updating for Apple's new "Website URLs" screen.

## v1.11.19
- Apple and Google sign in on iPhone and iPad use a full page hop, not a pop-up (fixes the Apple loop, to be confirmed by Mark).
- "A new version of the app is available" bar at the top with Update now; the app checks for updates every 30 minutes and on reopening.

## v1.11.17
- Copyright line on the loading screen, sign in page and Settings. Leaflet headline updated.

## v1.11.16
- People can now mark the days they are free instead of the days they are busy (My dates, "Mark free days").
- Leaflet PDF fixed for phone viewers (no more black boxes behind the phones).

## v1.11.15
- Two page "at a glance" leaflet: docs/the-get-together-at-a-glance.pdf (source: docs/at-a-glance/at-a-glance.html, real app screenshots with made-up demo people).
- Confirmed by a real Android user: Google sign in works.

## v1.11.14
- Apple sign in no longer goes round in a silent loop: it explains what happened.

## v1.11.13
- Device check: 27 screen sizes (iPhones including iPhone Duo estimates, Android phones, foldables, tablets, laptops) all pass after fixing the toolbars on small phones.

## v1.11.12
- Fixed Safari showing "Response served by service worker has redirections" instead of the app.

## v1.11.11
- "TOGETHER" in the logo is now all pink everywhere (it could read "GET HER" before).

## Mark needs to do
- Paste the new reviewer notes (they now mention Report and Hide):
  1. Open STORE.md in GitHub: https://github.com/Learning-Development667/When-s_the_party/blob/main/STORE.md and find **Notes for the app reviewers**. Copy the quoted paragraph.
  2. Apple: open https://appstoreconnect.apple.com/apps , tap The Get Together, then **App Review Information**. Paste it into **Notes** and tap **Save**.
  3. Google: open https://play.google.com/console , open The Get Together, then **App content**, then **App access**. Paste it into the instructions box and tap **Save**.
- Check for safety reports once a day (Apple expects action within 24 hours of a report):
  1. Open https://console.firebase.google.com/project/the-get-together-74db2/firestore/databases/-default-/data/~2Ffeedback
  2. Look for new entries with topic **safety**. calId is the group, aboutUid is the person, partyId is the party. Tell me about any and I'll help you act on it.
- Once TestFlight shows version 1.12.72 (after the daily release, around 6pm), clear the information days off your calendar:
  1. Open the app, tap **My dates**, tap **Add**, then **From my phone calendar**, then **Read my calendar**.
  2. Under **Which calendars count?**, switch off every calendar that's just information (holidays, birthdays, football, F1, the shared one). Leave on the ones with your real plans.
  3. Open **Nothing to bring in now: clear these?** and untick any day you really are busy (what's on it is shown under the date).
  4. Tap the button at the bottom (it says **Clear** and a number). Your calendar should now only show the days you're really busy.
- Apple account deletion (Apple's rule that deleting an account must tell Apple). Check the Apple key in Firebase:
  1. Open https://console.firebase.google.com/project/the-get-together-74db2/authentication/providers
  2. Click **Apple**.
  3. Check **Services ID** says uk.co.mark1apps.gettogether.web
  4. Under **OAuth code flow configuration**, check **Apple team ID** is A392BQGV4Z and that **Key ID** and **Private key** are filled in (the key from https://developer.apple.com/account/resources/authkeys/list with "Sign in with Apple" ticked). Click **Save** if you changed anything.
- Once the next TestFlight build is on your iPhone, test deleting an Apple account (use a spare Apple ID, not your main one):
  1. In the app, tap **Continue with Apple** and set up a profile.
  2. Open Settings, tap **Delete my account**, confirm with Apple, then tap **Delete my account for good**.
  3. On the iPhone, open **Settings**, tap your name, then **Sign-In & Security**, then **Sign in with Apple**. "Get Together" should no longer be listed. If it is, tell me.
- Google Play account deletion link and photos:
  1. Open https://play.google.com/console and choose **The Get Together**.
  2. Go to **Policy and programmes**, then **App content**, then **Data safety**. For the account deletion link use https://the-get-together-74db2.web.app/privacy#delete-account
  3. In the same form, check **Photos** is declared as collected (profile and group photos), not shared, optional. Save.
- Apple privacy labels: open https://appstoreconnect.apple.com/apps , choose The Get Together, then **App Privacy**, and check **Photos or Videos** and **Other User Content** (feedback) are listed as collected, linked to the user, not used for tracking.
- On an Android phone, once the next Google Play test build is installed: open Settings, tap your name card at the top, then **Add a photo** (or **Change photo**). Android should ask to allow the camera; tap **While using the app** and check the camera picture appears.
- On your iPhone, once v1.12.60 is in TestFlight: open a confirmed party and tap "Add to my calendar". It should open your phone's own add-event screen. Tell me if it doesn't.
- On your iPhone, once v1.12.58 is in TestFlight: open My dates, tap Look, tap a day, and check "In your phone calendar" now shows your events (it used to say "Looking..." for ever). Then try Add, From my phone calendar.
- Read testers' feedback here: https://console.firebase.google.com/project/the-get-together-74db2/firestore/databases/-default-/data/~2Ffeedback
1. Follow SETUP.md from top to bottom (about an hour, no command line): https://github.com/Learning-Development667/When-s_the_party/blob/main/SETUP.md
2. Add the "When's the Party" background picture (SETUP.md, Part 12). Until then that calendar shows the brand gradient.
3. Try the app on a real iPhone and a real Android phone using the checklist in SETUP.md, Part 11, with a second account on a second device. Tell me about anything in "Left over from the review", item 1, that doesn't behave.
4. Read STORE.md and do parts 3 to 5 when you're ready for the store apps (your Google Play account is already set up): https://github.com/Learning-Development667/When-s_the_party/blob/main/STORE.md
5. Keep the GitHub repository public (that is what keeps the reminders free) and never click "Upgrade" in Firebase.
