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

## Phase (b): calendars, invites, security
- The 3 calendar limit is enforced with three "owner slot" documents per person: a calendar can only be created in the same batch that takes a free slot, so the rules (not the app) stop a fourth.
- Every calendar has one owner (its creator) who is always an admin. Other admins cannot demote or remove the owner, so a calendar can never be left with nobody in charge.
- The owner can hand the calendar to another member when leaving (that person becomes admin and owner). A handed-over calendar frees the old owner's slot and does not use one of the new owner's.
- Only the owner can delete a calendar; other admins can do everything else. Deleting a whole group's plans felt too risky to give to every admin.
- Invites are a 24 character random token (about 139 bits). The calendar stores the current token and joining is checked against it, so resetting it kills old links at once.
- Invite documents can be fetched by exact token only and show just the calendar name, so a join screen can say what you are joining.
- Removing a member also resets the invite link, so they cannot walk straight back in with the old one.
- An invite opened while signed out is remembered and picked up straight after sign in or sign up.
- "Join calendar" takes a pasted link. QR codes are scanned with the phone's own camera (in-app scanning isn't available on iPhone).
- Member names, birthdays and photos are copied into each calendar, so only fellow members can ever read them; the private profile is readable by its owner alone.
- Photos and backgrounds are base64 in their own documents (photos under 60KB, backgrounds under 450KB of text) so lists stay fast and nothing needs Firebase Storage.
- Built-in backgrounds: five brand gradients plus any image found in brand/backgrounds. "When's the Party" picks its own built-in automatically and shows the brand gradient until whens-the-party.webp is added.
- My list of calendars is kept on my private profile and heals itself if I am removed or a calendar is deleted.

## Phase (c): availability and the year view
- My dates are entered once and mirrored to every calendar I'm in (one atomic write), because being busy is about the person, not the group.
- Statuses are stored as single letters (b, m, e, and f for "free on a day that normally repeats"). There is no field for a reason anywhere, and the rules reject extra fields.
- Zoom is the same grid at two sizes: the year shows 2 mini-months across on a phone (3 on tablet, 4 on desktop); zoomed shows one big month across (2 on larger screens). Tap a month or spread two fingers to zoom in, pinch to zoom out.
- In the year view the day cells are too small to tap reliably, so a tap zooms in; days are tapped in the zoomed view. Press-and-drag range selection works in both views.
- Range select: on touch, hold for a moment then drag (so ordinary scrolling still works); with a mouse, just drag. The page drifts when your finger nears the top or bottom edge.
- A tap toggles a day; a dragged range always sets (never toggles), so a range can't half-undo itself.
- Changes save automatically about a second after the last tap, and straight away if the app is closed or hidden.
- Never colour alone: each level has its own corner shape (star, dot, ring), amber is also striped, the zoomed view prints the percentage, and every day has a spoken label for screen readers.
- Past days in the current month are shown faded and can't be changed.
- Old dates are cleaned out when you next save, to keep documents small.

## Phase (d): recommendations and filters
- Top 5 dates: highest score first; ties go to Saturday, then Friday, then Sunday, then the soonest. No more than two dates from the same week, so the list offers real choice.
- Today is never recommended (too late to plan), only tomorrow onwards.
- Best months are ranked by the number of perfect plus good days, then perfect days, then average score. The top five are shown with a bar.
- Filters apply to the calendar and to both recommendation lists. Days ruled out by a filter are shown as empty outlines rather than hidden, so the calendar keeps its shape.
- "Weekends only" means Saturday and Sunday.
- Must-have people: a day only counts if each chosen person is free (or evening only, when the Evening filter is on). Someone who hasn't added dates counts as free.
- Filters are remembered per calendar for the current visit, not saved to the account, so they never surprise you next time.
- Every recommendation card shows "Based on X of Y members" and says when filters are on.

## Phase (e): overlays and birthdays
- F1 and bank holiday data is stored in Firestore by the weekly GitHub job and read from there (so it works offline). Until the job has run for the first time, the app fetches both straight from the source and keeps a copy for a week.
- An F1 weekend is marked from the first practice day to race day. This season and next season are both fetched, because the rolling 12 months crosses the winter break.
- Bank holidays for all three divisions are merged and labelled: "all of the UK", or the nations they apply to.
- Special days are worked out in the app (no data to fetch): Christmas Day, Boxing Day, New Year's Eve, Easter Sunday, Mothering Sunday and Father's Day.
- A 29 February birthday is shown on 28 February in years that aren't leap years.
- Each layer has its own marker shape as well as colour (slanted block, circle, diamond, dome), so they can be told apart without colour.
- Layer choices are saved on the person's account, so they follow you between devices and never affect anyone else.
- The year view shows up to three markers per day; the day sheet lists every one in words.

## Phase (f): parties and votes
- Votes live in a map on the party document, so counts and names update live from one read. The rules let each person change only their own entry.
- The organiser is marked "Going" automatically when they nominate.
- Voting closes at the end of the chosen day. The default deadline is a week away, or the day before the party if that's sooner.
- After the deadline nobody can add or change a vote, but a vote can still be withdrawn (plans change). The rules enforce this, not just the app.
- Only the organiser or an admin can edit, confirm, re-open or delete a party.
- Everyone gets the confetti once: the person who confirms sees it straight away, and each other member sees it the first time they open the confirmed party on a device.
- "Add to my calendar" makes a standard .ics file with a reminder the day before. With a time it runs for three hours in local "floating" time; without a time it is an all-day event. On iPhone it goes through the share sheet, which is the reliable route to Calendar from a home screen app.
- "Share to WhatsApp" uses a wa.me link with the title, date, time, place and a link back to the party.
- Confirmed parties get a pink ring on the calendar and parties being voted on a purple ring. The home countdown shows the next confirmed party across all my calendars and ticks every second.
- If an organiser leaves or deletes their account, the party stays for the group with their name removed.

## Phase (g): notifications and the GitHub Action
- Pushes are sent by a GitHub Actions job using the Firebase Admin SDK, because Cloud Functions need the paid plan. The repository is public, so Actions minutes are free.
- The app writes a tiny "outbox" request when a party is nominated or confirmed; the job turns it into a push. The app can create these but never read them, and the job checks the sender is still a member and the party is real.
- The outbox job runs every 15 minutes, so party pushes can take up to 15 minutes (GitHub can run a little late at busy times). This is the trade-off for staying free.
- Each party gets one "nominated" push, and at most three "confirmed" pushes however often it is re-opened, so nobody can spam a group.
- "Vote closing" goes out 24 hours before the deadline, only to members who haven't voted. If the deadline is under 24 hours away when the party is nominated, the nomination push already carries the deadline and no second reminder is sent.
- Birthday reminders go out 7 days before, only to people who share a calendar with that person (checked against real membership), once per person even if you share several calendars.
- The 30 day nudge is sent at most once every 30 days and only to people who are in at least one calendar.
- The job's logs only ever contain counts. Names, titles, ids and device tokens are never logged, because public repository logs are public.
- The daily run re-enables its own workflow, because GitHub switches off schedules on repositories with no activity for 60 days.
- The service worker shows pushes itself from data-only messages, so the Firebase SDK isn't loaded in the worker and the notification always appears (iPhone requires that).
- Device tokens are stored on the private profile (up to 12 devices), refreshed weekly, removed on sign out, and cleaned up by the job when a device stops accepting pushes.
- Each notification type has its own switch, saved on the account so it applies to every device; "Notifications on this device" is the per-device master switch.

## Phase (h): settings, delete account, tour, polish
- Settings has one section each for profile, notifications, calendar layers, appearance, sign in methods, help (tour, install, privacy) and account (sign out, delete).
- Delete my account first works out a plan per calendar: leave it, hand it over to another admin (if I own it and one exists), delete it (if I'm the only person in it), or stop (if I'm the only admin and others are still in it). The last case blocks deletion until I make someone admin or delete the calendar, as briefed.
- A calendar I'm alone in is deleted with my account, because nobody else could ever open it again.
- Firebase only allows an account to be closed shortly after signing in, so the app asks you to confirm with your password, Apple or Google before anything is deleted. That way it can never delete the data and then fail to close the account.
- If closing the sign in still fails at the very end, the person is signed out and told to sign in once more to finish. The profile screen then offers "Finish deleting this account" (remembered on that device), or a small "Delete this account" link for any account that has been here before but has no profile. Brand new people never see either.
- The tour is five short cards, shown once after the first sign in (and after any invite has been dealt with), skippable at any point and replayable from Settings.
- The last tour card offers to turn on notifications, because asking at a moment the person understands gets far more yeses than asking on first load.
- Sheets render straight into the page body so they always cover the whole screen, trap keyboard focus and close with Escape.
- Each screen sets the page title, and there is a "Skip to content" link for keyboard and screen reader users.
- The service worker carries a build stamp, so every deploy is picked up and the app offers a "Refresh" toast; it never caches a fallback page in place of a missing file.
- SETUP.md keeps Mark off the command line entirely: the GitHub deploy workflow installs the hosting files, security rules and indexes from one secret.
- The Apple domain verification file, if Apple asks for one, is added through the GitHub website into public/.well-known and deployed like everything else.

## Independent review (v1.8.0)
A fresh reviewer agent checked security rules, privacy, iPhone behaviour, accessibility and cost. It found no critical issues, and a non-member could read nothing in any probe. These decisions came out of fixing what it did find:
- Every field in the rules is now typed and sized (dates, statuses, timestamps, ids, images), so nobody can stuff megabytes into a document or swap a status for free text. The "no reasons" promise is now enforced on the values, not just the field names.
- The 3 calendar limit: a slot now stays taken until the calendar is deleted, even after handing it over. Before, two accounts could pass calendars back and forth to dodge the limit. The app says "You've created X of your 3 calendars".
- A profile can't be deleted while it still owns a calendar (the rules check each slot), so a calendar can't lose its owner that way.
- Membership only counts while the calendar document exists, so a half-deleted calendar is locked rather than left open.
- Reset invites are kept as "revoked" markers and never deleted, so an old link can never be pointed at a look-alike calendar.
- Removing a member, clearing their dates and photo, and resetting the invite now happen in one all-or-nothing step. The scheduled job then takes their votes and name off that calendar's parties.
- Admins can only delete someone's dates or photo as part of removing them, and nobody can claim someone else confirmed a party or slip in a late vote while editing.
- Images are plain base64 data only (checked in the rules and again in the app), and the content policy no longer allows images from other websites, so an uploaded background can never make members' phones call an outside server.
- The notification request box is bounded: fixed ids, real parties only.
- The scheduled job checks real membership before using a calendar's name in a nudge, only forgets a device when Firebase says it has truly gone, trims titles by whole characters, and catches up on a birthday reminder if a daily run is missed.
- A weekly sweep removes anything left behind by deleted accounts or half-deleted calendars.
- Public job logs no longer include counts for birthdays or nudges, because a count on a given day could hint at someone's birthday.
- Signing out or deleting the account wipes the offline copy of calendars, names, photos and dates from the device, then reloads.
- Dates now save a few seconds after the last change (and at once on Done or when the app is hidden) and each calendar is written separately, which cuts writes by about ten times and stops one stale calendar blocking a save.
- Photos and backgrounds carry a version number and are loaded from the device unless the version has changed, instead of through live listeners, to stay well inside the free data allowance.
- iPhone: a night-coloured strip sits behind the status bar on every screen, and the sticky tabs sit below it, so nothing hides under the clock.
- White text on the brand gradient uses a deeper pink end (#D81B60, 4.9:1). The brand gradient itself is unchanged where there is no text on it.
- The focus ring is a strong purple in light mode and sky blue in dark mode.
- "Everyone free" now has a dark ring and "80% or more" a dotted texture, so the bands are distinct without colour. Amber stays striped and under 60% plain.
- Once zoomed into a month, pinching is left to the phone so anyone can magnify the page; pinching inwards at normal size still returns to the year.
- "Add a date range" lets you type two dates, which is the keyboard and screen reader route to what dragging does.
- "Add to my calendar" on iPhone uses the share sheet or opens the calendar file directly, with "Use Google Calendar instead" as a fallback that works everywhere.
- The service worker's build stamp is a fingerprint of the files, so a deploy that changes nothing people download costs them no data; docs-only commits don't trigger a deploy.
- Known and accepted: an owner can hand a calendar to a member without asking them first (they can hand it on or delete it); the scheduled job and the deploy share one service account key; App Check is not switched on.

## Changes after Mark's review (v1.9.0)
- Everyone gets their own blank Get Together on first sign in, named "<first name>'s Get Together". It always uses owner slot 1, so it can only ever be made once per person, even with two devices open.
- If someone deletes their own Get Together it is not made again automatically (that would undo their choice); "Start a calendar" is offered instead.
- The limit of three is kept in the rules as a silent safety cap but is no longer presented as a feature. Home shows "My Get Together" and "Calendars I've joined", with "Add another" as a small link.
- Renaming a calendar to "When's the Party" picks up its built-in picture automatically, unless a background has already been chosen. This is how Mark's own Get Together becomes When's the Party.
- Parties make you busy everywhere: going to a confirmed party marks that day Busy in all your calendars, and a Maybe marks it Maybe. It is stored as a third layer ("auto") holding only a status letter, so other calendars cannot tell which party or calendar it came from. The rules reject anything but a date and a letter.
- Order of layers: what I marked myself wins, then party days, then my weekly repeat. I can free up a party day by tapping it.
- Party days are kept in step by the person's own app (a few seconds after it opens or a party changes), not by a server. If someone never opens the app after a party is confirmed, their other calendars catch up the next time they do.
- In the party's own calendar the day sheet says "Going to <party>", because those members can see the party anyway. Everywhere else it just says Busy.
- Party days alone do not count as "has added dates", so the "hasn't added any dates yet" label stays honest.
- Once a party is confirmed, its page no longer shows the "how free is everyone" panel, because everyone going now counts as busy that day.
- Calendar import is by file (.ics). A web app is not allowed to read a phone's calendar directly (only an installed App Store or Play Store app can), so a file is the only route that needs no extra accounts and sends nothing anywhere.
- The import reads timing fields only. Titles, places, people, notes and links are dropped line by line before anything else happens, so they never exist in the result. A unit test feeds in a "secret" event and checks none of its words come out.
- Import rules: all-day events and anything running past 6pm become Busy; daytime events that finish by 6pm become "Evening only free"; cancelled events and ones marked as free time are ignored; repeating events are expanded for the next 12 months. Each kind can be switched off before importing.
- Import only fills days that are free. Days already marked by hand are never overwritten, and the toast offers Undo.
- Not built yet, on purpose: a "Connect Google Calendar" button. Google can return busy times only (no details), which fits the privacy promise, but it needs Google to verify the app first, or it is limited to 100 named testers. Apple offers no equivalent for web apps. This needs Mark's go-ahead.
- "Sending the invite to everyone's app" is done by sharing the invite link (for example in the WhatsApp group). Inviting a named person inside the app would mean searching for people by email, which the app deliberately does not allow.

## Import becomes "coming soon", and the store plan (v1.10.0 onwards)
- Mark's rule for calendar import: it must work on iPhone and Android, be done entirely by the user, and need nothing from him. The file import met "nothing from him" but not "works on iPhone" (Apple offers no export on the phone), so it is withdrawn from the web app and shown as "Coming soon". The file reader stays in the code because the store apps reuse its day-sorting rules.
- "Connect Google Calendar" on the web is dropped for good: it needs Google to verify the app, which needs Mark. In the store apps it isn't needed, because the phone's own calendar already includes any Google, iCloud or Outlook calendars the person has added to their phone.

## Store apps (v1.11.0)
- The store apps are the existing web app inside Capacitor 8 shells, not a rewrite. One codebase, one set of accounts and data, and the website keeps working.
- Calendar import in the store apps reads the phone's own calendar after the person taps Allow. That covers Google, iCloud and Outlook calendars alike, needs no accounts or keys, and needs nothing from Mark per user.
- The calendar reader is a small plugin written for this app rather than an off-the-shelf one, so its privacy promise can be read in a few lines: the native code only ever requests start, end, all-day, availability and status. Titles, places, people and notes are never requested, so they can't leak through a bug in the web code.
- Events marked "free", cancelled events and (on Android) invitations the person declined are ignored.
- The same day-sorting rules as before decide the result: all-day and evening events become Busy, daytime-only events become "Evening only free".
- Sign in with Google and Apple uses the phone's own sign in sheets, then hands the result to the same Firebase web sign in the website uses, so "one person, one account" linking works the same way.
- The Facebook part of the sign in plugin is left out of the iPhone app entirely, so there is no tracking code for Apple to ask about.
- Push in the store apps uses the phone's own notification system. The scheduled job now sends one message that both the store apps and the website can show.
- The app id is uk.co.mark1apps.gettogether on both stores, matching the App ID already created for Sign in with Apple.
- Firebase settings for the apps are fetched by GitHub with the existing secret (and the apps are registered in Firebase automatically), so there are no config files for Mark to download.
- Invite and party links always point at the public website, so they work for people who don't have the app. Opening the app directly from a link (universal links) is left for later because it needs values from the finished store listings.
- Signing and store upload are not built yet: they depend on accounts and keys only Mark can create (STORE.md).

## Mark 1 Apps logo on the loading screen (v1.11.2)
- The brand kit has no Mark 1 Apps logo file, and the reference loading screen showed the name as text, so that is what was built. A logo was not invented: it is Mark's company mark and must be the real artwork.
- The loading screen now has a slot for it. Once brand/logo/mark1apps-on-dark.svg (or .png) is added, the build swaps the text for the logo, with no code change. It is decided at build time, so there is no flicker and no wasted download.

## Mark 1 Apps logo (v1.11.3)
- Mark supplied the logo as navy line art on white. It was traced into a vector (one clean shape) rather than simply recoloured, because the original has a soft shadow that turned into a white glow on the dark screen.
- On the loading screen the logo sits under "by" and above the version, sized to the screen height (52 to 92 pixels tall) so "MARK 1 APPS" stays readable.
- The middle of the loading screen now centres in the space above the footer, so the bigger logo can never overlap the loading bar, even on the smallest iPhone.
- A navy version is kept for light backgrounds (store listings, documents); the original file is kept alongside for reference.

## Privacy contact (v1.11.6)
- The privacy policy's contact address is support@mark1apps.co.uk, as Mark chose. Both app stores need a working contact on the policy, so that inbox should be monitored.

## Loading screen timing (v1.11.8)
- The loading screen now stays at least 2.8 seconds (BRAND.md asks for at least 1.8). At 1.8 it left just as the "by Mark 1 Apps" line and logo were fading in, so they were barely seen. Mark asked for an extra second.
- The computer install help now also covers Safari on a Mac (File, then Add to Dock).

## Checking every screen size (v1.11.9)
- Sign in on laptops: the sign in panel was centred even when it was taller than the window, which pushed the Apple button out of reach above the top. It now starts at the top whenever it doesn't fit.
- Two kinds of device check, because they catch different things:
  - A size sweep in Chrome's engine across 27 screen sizes (iPhones including both iPhone Duo screens, Android phones and foldables, tablets, laptops), 11 screens each, with automatic checks for anything spilling off the side, cut off at the top or clipped. Android's Chrome uses the same engine, so this is a faithful check for Android.
  - Real iPhone Safari, in Apple's own simulators on a GitHub Mac ("iPhone check" workflow), because Safari has its own quirks a size check can't see. It uses local test emulators and made-up demo people, never real data, and saves contact sheets into docs/device-screenshots/iphone/.
- iPhone Duo screen sizes in the sweep are estimates from Apple's published resolutions, until a simulator for it is available on GitHub's Macs.
- Calendar links can now open a particular tab or view (?tab=, ?mode=mine, ?zoom=, ?day=), which the simulator check uses and which can be used in notifications later.
- A test-only sign in (?demo=) exists only in builds made with VITE_DEMO_SIGNIN=1 and only talks to the local emulators. The real website build doesn't contain it (checked).

## Wordmark colours (v1.11.11)
- "TOGETHER" is now all pink. With "HER" alone in pink, the logo could read "GET HER", which Mark rightly said looked creepy. All pink keeps the party feel, keeps it one word, and still contrasts with the purple "THE" and white (or night) "GET".
- Changed everywhere it appears: the animated loading screen, sign in, the home page header, the logo files (SVG and PNG) and the iPhone startup pictures.

## Safari "Response served by service worker has redirections" (v1.11.12)
- Firebase Hosting forwards /index.html to / (clean addresses), so the offline copy of the app page was saved as a forwarded response. Chrome accepts that; Safari refuses to open the page. The offline cache now fetches the page from / and rebuilds anything forwarded as a plain response before saving or serving it. Tested behind a server that forwards exactly like Firebase, online and offline.

## Device check fixes (v1.11.13)
- The size sweep (27 sizes, 11 screens each) passed on 25 sizes. The two failures were both 320 wide (original iPhone SE, narrow windows): the round Layers, Filters and Zoom buttons sat on top of "My dates". On screens under 360 wide the switch now gets its own row and the tools share the row below, with their labels back.
- Spotted by eye, not by the automatic checks: in My dates, the Import button was half hidden behind Done on most phones (it scrolled sideways, which nobody would guess). On phones Repeat, Range and Import now share the width without icons, and "Soon" sits as a small badge on Import.
- Settings at 320 wide: the Match phone / Light / Dark switch spilled off the side. Switches inside cards drop their icons on the smallest screens.
- Rechecked: every screen clean on 320, 360 and 375 wide and both folding phone cover screens.

## Apple sign in "looping" (v1.11.14)
- When a full page sign in (used by the iPhone home screen app, and whenever a pop-up is blocked, as inside other apps' browsers) came back from Apple with no answer, the app quietly showed the sign in page again, which felt like a loop. It now says so, once, and suggests opening the site in Safari or Chrome if it was opened inside another app.
- Errors from that full page route used to go through the email wording ("That email and password don't match"). They now get the same Apple or Google wording with Firebase's reason as the pop-up route.
- If the app's own files fail to load (for example in the moment an update lands), it reloads once by itself, then shows "That didn't load" with a Try again button, instead of leaving the loading screen running.

## Mark busy days or mark free days (v1.11.16)
- Mark asked whether people could mark the days they are available instead of the days they are not. Each person now chooses in My dates: "Mark busy days" (as before: blank days count as free) or "Mark free days" (blank days count as busy). It's a per-person setting stored with their dates, so a group can mix both and the group calendar scores everyone the same way.
- In "Mark free days", Free is the first brush, free days show in mint and blank days are faded and faintly striped. Tapping a free day again un-marks it. Repeat weekly offers "Free every Friday" style patterns.
- Someone who switches to "Mark free days" but hasn't marked anything yet still counts as free to everyone else, so choosing it never blanks out the group calendar by accident.
- Switching back keeps busy, maybe and evening marks and drops the free-only ones, which no longer mean anything.
- Security rules accept only "busy" or "free" for the setting, and nothing else new (tested).
- PDF leaflet: now one high-resolution picture per page, because some phone PDF viewers drew the phones' soft shadows as black boxes. Leaflet wording mentions marking free days.

## Copyright line (v1.11.17)
- "© 2026 Mark 1 Apps Ltd. All rights reserved." on the loading screen (under the version), at the foot of the sign in page and in Settings. The year is worked out automatically, so from 2027 it reads "© 2026-2027". The leaflet carries the same line.
- Leaflet headline is now "Mark when you can make it", to cover marking busy days or free days.

## Apple sign in on iPhone, and updates (v1.11.19)
- A check of the Firebase Apple settings (the "Check Apple sign in" workflow, which prints only safe facts) showed everything correct after the Key ID fix, but no Apple sign in had ever completed. On Mark's iPhone it looped with no message, which points at Safari losing the pop-up's answer.
- On iPhone and iPad, Apple and Google sign in (and linking) now use a full page hop through the site's own address instead of a pop-up, as Firebase recommends for Safari. If it comes back empty, the app says so (v1.11.14).
- New version bar: a bar across the top, "A new version of the app is available", with Update now (Mark's request). The app checks for a new version every 30 minutes and whenever it's reopened. On the sign in page it simply loads the new version, since there's nothing to lose.

## Apple invalid_client, and a livelier sign in page (v1.11.21)
- With the full page sign in, Apple's real error showed: invalid_client. The "Check Apple sign in" workflow now asks Apple directly (with a deliberately made-up code) whether it accepts the key stored in Firebase, without ever printing the key. CORRECTION (v1.11.22): a control with a random key got the same answer, because Apple checks the sign in code before the key. So that test proved nothing and has been removed. invalid_client really does mean Apple rejects the key: the fix is a fresh Sign in with Apple key, configured for The Get Together's App ID, with its Key ID and full .p8 contents in Firebase.
- Long Apple/Google errors are cut down to their short code (for example "invalid_client, auth/invalid-credential") instead of a wall of text.
- Sign in page (Mark: "bland"): floating 3D icon with a glow, gently falling confetti, centred lettering, a mini week where Saturday glows as the day everyone's free, a welcome heading ("Let's get everyone together", or "You're invited!" when joining) and a party-gradient Sign in button. Animations stop for people who ask their phone for reduced motion, and short phones get a tighter version so the sign in buttons stay on the first screen.

## Sign in page: days hop (v1.11.24)
- The mini week on the sign in page now hops one day at a time, each on its own uneven rhythm so it looks random, as if someone is picking a day (Mark's idea). Saturday keeps its glow. Off for people who ask their phone for reduced motion.
- Apple sign in: Mark made a new Sign in with Apple key (the old Key ID 52V32C829J wasn't in his Apple account at all) and saved it in Firebase; the stored settings check out. Apple still answers invalid_client, so the next suspect is the key and the Services ID being attached to different App IDs (Mark also has a Daybook app). Waiting on screenshots of both.

## Apple sign in on the website uses Apple's own sign in code (v1.11.25)
- Firebase's usual Apple route kept failing at its last step: after Face ID or Touch ID, Firebase swaps a code for a token using the private key, and Apple answered invalid_client every time, even with a brand new key and every setting checked. That route also showed Firebase's plain "CONTINUE TO THE APP" page, which Mark rightly called naff, and which can't be restyled on the free plan.
- The website now uses Apple's own sign in code (Sign in with Apple JS, pop-up mode). Apple hands back a signed ID token directly and Firebase only checks it (signInWithCredential), the same way the store apps sign in. No private key is involved, and Firebase's grey page never appears.
- Apple's window must open straight from the tap, so Apple's script and the one-time code (nonce, SHA-256 hashed for Apple) are prepared as soon as the sign in page opens. If Apple's script can't load, the old Firebase route is still there as a fallback.
- Closing Apple's window shows nothing; any other problem shows Apple's short reason. Tested with a stand-in for Apple's script (success, cancel, failure). Security header now allows appleid.cdn-apple.com (script) and appleid.apple.com (connect).

## Photos crashing the iPhone (v1.11.27)
- Mark's iPhone crashed taking a calendar background photo, and the camera blacked out when he switched to the selfie camera.
- Cause 1, memory: the app opened the photo at full size (up to 48 megapixels, about 200MB once opened) and then made up to five full-size copies while shrinking it. With the camera also open, iOS closed Safari. Now the photo is shrunk in a single step as it's opened (1600px for backgrounds, 256px for profile photos), the big picture is let go straight away, and any further shrinking works from the small copy. Tested with a 48 megapixel photo: 1600x1200 background in about 0.15 seconds.
- Cause 2, camera: the "Take a photo" button forced the rear camera, and switching to the selfie camera inside that can black out on iPhones. There's now one button, "Take or choose a photo", and the phone offers Take Photo or the photo library itself, with both cameras.

## The app's own camera (v1.11.28)
- Even after the memory fix, Mark's iPhone camera blacked out when switching to the selfie camera. That screen belongs to iOS (the camera it opens for websites), so the app now has its own camera instead: a live picture, a Flip button (selfie or back camera), a shutter, and a Library button for an existing photo. It uses the standard web camera feature, so it works the same on iPhone, Android and laptops.
- Profile photos start on the selfie camera with a round guide; calendar backgrounds start on the back camera at 4:3. A selfie is saved the way the preview showed it (mirrored). The picture is cropped to what the preview showed, then shrunk as before, so nothing large is ever kept.
- If the phone can't use the camera (no camera, or camera access turned off), the app says so and offers the photo library instead.
- Tested with Chrome's pretend webcam: preview, flip, shutter, and the photo landing on the profile.

## Birthdays easier to spot, rename confirmation (v1.11.29)
- Mark thought his birthday hadn't reached the calendar. It had (checked: the day is marked and named "Skidz's birthday"), but only as a tiny pink dot among the green days. In the month view a birthday now also gets a small cake in the corner.
- Renaming a calendar worked, but the "Calendar renamed" message sits at the bottom of the screen, behind the phone's keyboard. The Save button now turns into a mint "Saved" tick for a moment and the keyboard closes.

## Naming the markers, green free days, My dates first (v1.11.30)
- Under each month in the month view there's now a short list naming its markers, for example "Sun 20 Father's Day", "Fri 11 to Sun 13 F1 Canadian Grand Prix" or "Mon 14 Skidz's birthday", so nobody has to guess what a diamond or dot means. A run of days with the same name (an F1 weekend) is one line.
- Birthdays show as a little cake in the marker row (the first try put it over the day number).
- Green means available everywhere, so in My dates free days are green too: soft green when free because nothing is marked, full green when marked Free. The Free button's swatch is green.
- "My dates" now comes before "Everyone" in the switch (Mark's call).

## Repeating patterns: "3 weeks in 4" (v1.11.31)
- Mark wants "busy every Tuesday evening for 3 weeks, free the 4th, then repeat, starting on a date I choose". Repeat weekly now offers, for each weekday, "Every week" or "Some weeks". Some weeks reads as a sentence: "Evening only for [3 weeks], then free for [1 week], starting [Tue 1 Dec]. Then it repeats." Weeks on and off go from 1 to 12, so it also covers every other week, 2 on 2 off, and so on. The start can be any of that weekday's dates from 4 weeks ago to 12 weeks ahead. A preview shows the next 8 weeks in colour so it's obvious it's right.
- Stored as cycle[weekday] = { s, on, off, from } next to the existing every-week repeat (a weekday has one or the other). Works in both ways of marking ("free every other Friday" too). Tapping a single day still overrides it. The security rules accept only a status letter, two week counts from 1 to 12 and a date, and nothing else (tested). 6 new unit tests, 1 new rules test.
- Welcome tour: "Mark when you can and can't", mentioning free days and patterns.
- Leaflet: headline "Mark when you can, and when you can't", steps and cards mention 3 weeks in 4, and a "Coming soon: import busy times from your own phone calendar" label.
- WhatsApp: sharing an invite already opens WhatsApp's own chooser, where you can pick any existing group or several people. A website (or app) can't create a new WhatsApp group or read phone contacts on iPhone, so that stays with WhatsApp.

## Named bars instead of icons, card names at the top (v1.11.32)
- Mark: "icons on days need to go and we need text", spread across days like Apple Calendar. The month view is now drawn week by week, with named bars under the dates: an F1 weekend is one bar across Friday to Sunday ("F1 Abu Dhabi GP"), and bank holidays, special days and birthdays get their own. A bar that carries on from the week before or into the next has square ends. Up to 3 rows of bars per week; the day's details still list everything. A short bar's name can run on into empty space beside it, and neighbouring bars go on separate rows so both names fit. Bars are pale in light mode and deep in dark mode so the names read on and beside them. The year overview keeps its tiny dots (too small for words). The month notes list and the cake are gone: the bars replace them.
- Christmas Day is both a bank holiday and a special day: it shows once.
- Bug fixed: when the weekly job hasn't yet saved F1 and bank holiday data to Firebase, the app is meant to fetch it directly, but on a phone that had visited before it never did (Firestore doesn't send a second "from the server" answer for a missing document). It now always falls back.
- Home: calendar names sit at the top of their cards (Mark's call), with the shading moved to the top so they stay readable on photos.

## Half days: AM free and PM free (v1.11.34)
- Mark: a day where you're free in the morning should be split into triangles showing AM free or busy and PM free or busy. Two half-day statuses now: AM free (new, "a": free in the morning only) and PM free (the old "Evening only", "e": free in the afternoon and evening). A half day is split corner to corner: top left is the morning, bottom right the afternoon and evening, green for free and pink for busy, on the calendar, the brush buttons and the repeat preview. Five brushes: Busy, Maybe, AM free, PM free, Free (Free first when marking free days). Half days work in repeats and cycles too.
- Scoring: a half day counts as half. With the Evening filter on (planning an evening do), PM free counts as free and AM free as busy.
- Security rules accept the new letter "a" in dates, repeats and cycles (tested). Privacy page and filter wording updated.

## Feedback button (v1.11.35)
- A big "Give feedback" button at the bottom of the home page and in Settings, for Mark's testers. It asks how it's going (5 faces), what it's about (broken, hard to use, looks and feel, an idea, something else) and for a message, with an optional "fine to email me". The app adds the version, device type and screen size and the page they were on.
- Saved in a private Firestore collection, feedback. The rules let a signed-in person add feedback about themselves only, with fixed fields and sensible sizes, and nobody can read, change or delete it through the app (tested). Mark reads it in the Firebase console. It isn't printed in GitHub logs, because the repository is public.

## Inviting people who already use the app (v1.11.36)
- Mark: Shelley already has the app, so he should be able to invite her inside it, not by QR code or link. The invite sheet now starts with "Invite someone who uses the app": everyone you share another calendar with is listed with an Invite button, and there's an email box for anyone else. The invite appears at the top of their home page ("Skidz invited you to join Skidz Die'n Out" with Join and No thanks), and the scheduled job sends a notification (using the "new party" notification switch).
- Joining from an in-app invite goes through exactly the same checked route as the link: the invite carries the calendar's current invite code, so resetting the link also cancels invites not yet accepted, and an expired one says so.
- Privacy: nobody can search for other users. An email invite only reaches an account whose email address is confirmed (Google and Apple ones are; email-and-password ones once the confirmation link is clicked), so someone can't sign up with another person's address to see their invites. Apple "Hide My Email" users have a private relay address, so pick them from the people list instead. Only the sender and receiver can see an invite; either can delete it; nobody can edit it. Old invites are tidied after 30 days. 3 new rules tests (83 in all).
- Any member can invite (everyone can already share the link); admins additionally manage people and settings.

## 2027 F1 races (v1.11.37)
- Mark asked for next year's F1 races. The weekly job already asks the free F1 data service (api.jolpi.ca) for this season and next, but it had nothing for 2027 yet (the last run saved only the 3 remaining 2026 weekends), even though the official 2027 calendar was announced on 16 September 2026.
- The announced 2027 calendar (24 rounds, Bahrain 12 to 14 March to Abu Dhabi 10 to 12 December, Las Vegas Thursday to Saturday) is now built in (src/lib/f1Known.js) and used only for a season the live service returns nothing for, in the app and in the weekly job. As soon as the service loads 2027, its data, including any later changes, takes over automatically. Dates were taken from several sports news reports of the official announcement, as Formula 1's own site couldn't be reached from the build environment.

## My dates on its own (v1.12.0)
- Mark: availability should stand alone, not sit inside every group. My dates is now its own screen (/me), opened from a card at the top of the home page. It's the only place to mark dates; every group reads from it (as the data always did: one master copy mirrored to each calendar). Inside a group there's only everyone's combined view, with an "Edit my dates" button (and the day details' My dates button) that opens My dates and comes back. Old ?mode=mine links redirect.
- Built with the agent review's marking fixes (full review: docs/reviews/2026-11-28-agent-review.json, report at https://claude.ai/artifact/FLer2ipoC4sBTxWf8ekevq):
  - Nothing lost: every change is written to the phone at once and saved within 0.7 seconds (was 4), and anything left unsaved is sent the next time My dates opens. Tested: a mark made 0.1 seconds before reloading survived.
  - Undo: an Undo button in the bottom bar (up to 40 steps), and Undo on the message after a range, a drag or an import.
  - Switching between "I'll mark busy days" and "I'll mark free days" now asks first and says exactly what happens (how many free marks are cleared, that blank days count as busy for 12 months), and it can be undone.
  - Half days explained: a line under the switch ("the top-left corner is the morning"), and a "How it works" section with the colour key and "Busy in the evening? Choose AM free".
  - Room: opens on this month's month view with no group header; on the original iPhone SE a full month now fits above the buttons (before, no day was visible). Whole year is a button in the title bar.
  - Contrast: soft green free days in dark mode and past days everywhere now pass WCAG 1.4.3 (My dates: 19 contrast failures to 0 in both themes).

## Agent fixes, batch 1: sign in and first run (v1.12.1)
- Apple and Google problems now show right under their buttons (and scroll into view), in one plain sentence with a next step ("Try again, or use your email instead"); the technical code is small underneath, for support. Coming back from Apple or Google with no answer is treated as cancelled. This was very likely part of Mark's "loop" feeling: the old message appeared off-screen below the form.
- Apple on the website never falls back to Firebase's own route (the one that failed with invalid_client): if Apple's script isn't ready yet it says so and asks for another tap; if it can't load at all (offline or a content blocker) it says that.
- A Create account / Sign in switch sits at the top of the form. New devices and invite links start on Create account; a device that has signed in before starts on Sign in. The heading and button change with it ("Creating your account..." while it works). Wrong email or password: "We couldn't sign you in with that email and password. New here? Create an account instead, or reset your password."
- Loading screen: the full 2.8 second animation plays on the first launch of each version only. After that it stays only while loading (at least 0.7s, so it doesn't flash), a tap skips it, and with Reduce Motion it doesn't wait at all. Second visit measured at 1.4s, was nearly 4.
- The "Try again" button on the "That didn't load" screen used an inline onclick, which the site's security header blocks; it's wired up properly now.

## Agent fixes, batch 2: pop-ups (v1.12.2)
- The phone's Back gesture (and the browser's Back button) closes the open pop-up and stays on the screen underneath. Each pop-up adds one history step, only the top one answers, and a pop-up closed by its own button takes its step off again (unless the screen has moved on).
- Pop-ups holding something typed or picked ask "Discard this?" (Discard / Keep editing) before closing by a tap outside, Escape, the X or Back: the feedback panel, Nominate or Edit a party, and the calendar name in Calendar settings. Buttons that save then close aren't asked.
- Feedback panel: only the message is needed (the face and topic are optional) and "fine to email me" starts unticked.
- Bug found while testing: addresses with extra details (/me?from=...&day=...) didn't open any screen, so "Edit my dates" from a group showed nothing. The router now matches the path only.

## Agent fixes, batch 3: groups (v1.12.3)
- Inviting is obvious: the unlabelled QR icon on the calendar header is now a white "+ Invite" button, and the invite sheet has a green "Send on WhatsApp" button (opens WhatsApp with the message and link) next to Copy link and Share.
- A group with only its owner shows "Get started": 1. Mark your dates (ticked once done, with a My dates button), 2. Invite your people (Invite button).
- Best dates first: a "Best dates" strip with the top 3 sits at the top of the group view, so the answer comes before twelve months of calendar.
- Honest numbers: the day details lead with people ("3/5" and "3 of 5 free, 1 maybe, 1 busy", or "All 4 can make it"), and Top 5 rows do the same, instead of a percentage where a maybe counts as half (so "80%" could mean only 3 of 5 free). The percentage still ranks the days. Named days show in Top 5 and the strip ("Boxing Day", "F1 Abu Dhabi GP").
- Best months are ranked by the share of good days, not the count, so the current part-month isn't penalised.

## Agent fixes, batch 4: camera and accessibility (v1.12.4)
- Camera: after a shot or a library pick the photo shows in its final shape with Retake and Use photo, and nothing is saved until Use photo (closing with a photo waiting asks first). Library now opens from inside the camera with the same preview. Focus goes to the shutter when it opens (it's never a disabled button, so keyboard and screen reader users land on it), Escape closes it, and the Library / Flip / Retake / Use photo buttons are 48px tall. Calendar backgrounds get a Remove photo button.
- WCAG 2.2.2: the sign in page's confetti, bobbing icon and hopping days stop after 8 seconds.
- WCAG 2.4.7: a white focus ring with a dark halo on buttons over photos and purple headers, and a clear ring on text boxes.
- WCAG 2.4.11: the page keeps the focused item clear of the sticky top bars and the bottom marking bar (scroll padding).
- WCAG 3.3.1: the sign in error is linked to the email field.
- Checked with axe-core on sign in, home, feedback, My dates, a group and the invite sheet, light and dark: no serious or critical failures (most of these screens had failures in the agents' review). A real VoiceOver / TalkBack check on phones is still needed before claiming full compliance.

## Mac: the iPhone app on Apple silicon Macs, plus the website (v1.12.7)
- Mark wants The Get Together on macOS. No separate Mac app (Mac Catalyst or Electron): that means a second build, second signing set-up and a second set of screens to test, for little gain.
- Instead: the iOS app already targets iPhone and iPad (TARGETED_DEVICE_FAMILY 1,2), so Apple lists it on the Mac App Store for Apple silicon Macs ("Designed for iPad") at no extra cost. In App Store Connect, Pricing and Availability, leave "Make this app available" ticked under "iPhone and iPad Apps on Apple Silicon Macs".
- Intel Macs and anyone else: the website, which Safari on macOS 14 or later can add to the Dock (File, Add to Dock) so it opens like an app.
- Before release, check the TestFlight build on a Mac (TestFlight for Mac) for sign in, notifications and the window resizing. The busy-only calendar plugin uses EventKit, which also works on the Mac.

## App Store key check (v1.12.8)
- A new key just for this app, "GitHub" (Admin), in App Store Connect. Its Key ID is not secret but lives in the APP_STORE_KEY_ID secret with the other two.
- .github/workflows/check-appstore.yml runs scripts/store/check-appstore.mjs: it makes a short-lived App Store Connect token from the three secrets and asks Apple whether the app record exists. It prints only pass or fix lines, never the key, so it is safe in a public repo's logs.

## iPhone to TestFlight pipeline (v1.12.10)
- .github/workflows/ios-release.yml, run by hand from the Actions tab ("iPhone to TestFlight"). Not on every push: the version goes up on every push, and a TestFlight build each time would bombard testers.
- Signing without a Mac or the developer website: scripts/jobs/ios-signing.mjs uses the App Store Connect key (Admin) to switch on push and Sign in with Apple for the app identifier, make an Apple Distribution certificate once, and make a fresh App Store profile each build. Xcode's own "automatic" signing was not used because it needs a development certificate and a registered device on a CI machine.
- The certificate's private key is kept in Firestore at ciSigning/ios, AES-256-GCM encrypted with a key derived from the App Store private key. The collection is not matched by the security rules, so no app user can read it; only the service account can. If the App Store key is ever replaced, the job revokes its own old certificate and makes a new one. It never touches other certificates (Daybook's).
- Build number: the workflow run number plus 100. Version: package.json. aps-environment is set to production for the store build only. No .ipa is kept on GitHub (the repo is public).
- First run worked first time (v1.12.10, build 101). Apple's one warning: from April 2027 uploads must be built with the iOS 27 SDK (Xcode 27). GitHub's macos-latest picks up new Xcode versions by itself, so nothing to do unless it lags.

## Android to Google Play pipeline (v1.12.12)
- .github/workflows/android-release.yml ("Android to Google Play"), run by hand, track input (internal by default).
- Upload key: made once in CI with keytool (RSA 4096, PKCS12), kept in Firestore at ciSigning/android, AES-256-GCM encrypted with a key derived from the service account's private key. If it can't be opened, the job stops with the Play Console upload key reset steps instead of quietly making a new key. Google Play App Signing holds the real app signing key.
- Upload: scripts/jobs/play-upload.mjs uses the Play Developer API with the existing FIREBASE_SERVICE_ACCOUNT (its own JWT for the androidpublisher scope; no extra packages). Google requires the first .aab by hand, so every run keeps the .aab as a 7-day artifact and the upload step explains itself instead of failing when Play isn't ready. If Google only accepts drafts (store listing unfinished), it sends a draft release.
- versionCode changed to major*1000000 + minor*1000 + patch (1.12.12 is 1012012) so patch numbers above 99 can't clash. Nothing had been uploaded with the old scheme.
- Mark wants open testing from the start (no tester lists or codes). The Android pipeline now defaults to open testing (the API's "beta" track); "internal", "closed" and "production" still work. Open testing needs Play Console's app content tasks finished and a Google review before testers can install. The iPhone equivalent is a TestFlight public link (an external group), which needs one Beta App Review.
- Play data safety declares Calendar events (optional, not shared): the store app's import turns phone calendar busy times into saved Busy days. The privacy policy now says import works in the store apps (coming soon on the website). (v1.12.16)
- Android release builds include native debug symbols (ndk debugSymbolLevel SYMBOL_TABLE) so Play's "no debug symbols" warning goes and crash reports are readable. No R8 minification yet, so no deobfuscation file is needed. (v1.12.17)

## Google Play declarations: child safety and advertising ID (v1.12.18)
- Social apps must publish child safety (CSAE) standards: added a "Child safety standards" section to the privacy page (https://the-get-together-74db2.web.app/privacy#child-safety) with zero tolerance, invite-only groups, how to report, review and reporting to the NCA / IWF, and Mark as the contact.
- In-app reporting: Give feedback has a new topic, "Report a safety concern" (topic 'safety', allowed by the rules; rules test added).
- Advertising ID declared No, and the Android manifest removes com.google.android.gms.permission.AD_ID in case a library adds it.

## Calendar import: check what each day is (v1.12.20)
- Mark imported his phone calendar and most days went busy, with no way to see why. The native plugin now also reads each event's title and calendar, and lists the phone's calendars. Titles are only ever held in memory and shown on the person's own phone; only Busy or Free per day is saved, as before. Privacy page, iPhone permission text and plugin comments updated to say exactly that. (Play data safety unchanged: titles are processed on the device, not collected.)
- Import sheet: choose which calendars count (birthdays, holidays and subscribed calendars start off), then "Check the days" lists every day with its events and a tick box, so reminders can be left out.
- My dates (store apps): a "What's on" button. While on, tapping a day opens a sheet with that day's phone calendar events and buttons to mark it, instead of painting.
- Others' dates still never show reasons: the brief's rule (never store or show reasons) stands. You only ever see your own events, on your own phone.
- Shared logic in src/lib/phoneCalendar.js with unit tests. Android build held back until Google's first open testing review is approved, so the review isn't restarted; the iPhone build goes to TestFlight now.

## TestFlight Public group is automatic (v1.12.21)
- Mark asked for new iPhone builds to reach the public TestFlight link without clicking. ios-release.yml now has a second job (on Linux, cheaper while it waits) running scripts/store/testflight-distribute.mjs: it waits for Apple to finish processing the build, sets "What to Test" (en-GB), adds it to the external group "Public" and submits it for Beta App Review. If Apple won't take it for review yet (for example another build is waiting), it says so in the run summary rather than failing.
- testflight-public.yml does the same by hand for a build that's already uploaded (inputs: version and build number).

## Store releases once a day, and the iPhone Duo (v1.12.22)
- Mark: store builds go out once a day unless he says otherwise; changes during the day are built and checked but not released, so testers aren't updated all day. daily-release.yml runs at 17:37 UTC: if package.json's version has no store-v<version> tag yet, it calls ios-release.yml and android-release.yml (now reusable) and then tags the release. "Run workflow" on it (with "force" if needed) releases straight away. The Store apps workflow still compiles both apps on every push.
- iPhone build numbers are now the UTC date and time (e.g. 2611291815), so they always go up however the workflow starts (a called workflow shares its caller's run number).
- iPhone Duo (following Mark's Daybook guide, https://claude.ai/artifact/AiGwpF2nzyGwKBakasM2n5): the "not optimised" look is the build being made with Xcode 26.6; anything before Xcode 27.1 runs letterboxed on the Duo's inner screen. ios-release.yml now runs on the xcode-27 runner and selects Xcode 27.1, like Daybook. check-xcode.yml checks that machine without building.
- Web layout against the guide's rules: column caps (720px, sheets 560px, dock 640px) were already there; added interactive-widget=resizes-content to the viewport, left and right safe areas on the top bar, page and dock (camera at the side when held sideways), and the iPhone Text Size setting (applyTextSize, as in Daybook, capped at 1.35x so the calendar grid still fits).
- Mark: always build on the latest Xcode. ios-release.yml now picks the newest non-beta Xcode on the build machine (Apple refuses beta builds) and stops if it is older than 27.1 (the Duo's minimum). When Xcode 28 ships, the runner label moves from xcode-27 to xcode-28. (v1.12.23)
- Mark: Android always on the latest versions too. android-latest.yml (Mondays 05:23 UTC, and on demand) runs scripts/store/android-latest.mjs on GitHub: newest stable Android platform for compileSdk and targetSdk, Android Gradle plugin, Gradle, Google services plugin and Java LTS (Temurin). It updates the files, builds the app (debug and the store bundle) and only if that works commits to main with a version bump. If the newest tools don't build yet, nothing changes and the run says why. Capacitor's own Java source level (21) is left to Capacitor. (v1.12.24)
- Home page and Settings end with a shared footer under Give feedback: the Mark 1 Apps logo (light or dark version to match the theme), "The Get Together v<version>" and the copyright. Not a link, as there's no company website yet. Checked on iPhone SE, iPhone 17 (dark) and Pixel: no sideways scroll. (v1.12.26)
- My dates: tapping a day painted it straight away, so Mark couldn't see what a day was. Now the first marking button is "Look" (an eye), chosen by default: tapping a day opens it with its mark, the phone calendar's events for that day (store apps; the website explains), and buttons to change it. Busy, Maybe, AM free, PM free and Free still paint quickly by tap or drag. The separate "What's on" switch is gone. Checked on iPhone SE and iPhone 17. (v1.12.28)
- My dates bottom bar redesigned (Mark: "cheap and clunky"): one floating glass panel. The marking choices are a segmented picker (Look, Busy, Maybe, AM free, PM free, Free) with small colour chips and the chosen one raised; Undo, Repeat, Range and Import are quiet icon-and-caption tools; Done is a gradient pill. "Soon" on Import is a small dot on the website. Checked on iPhone SE, iPhone 17 (dark) and Pixel, no sideways scroll. (v1.12.29)
- Home page polish (Mark: My dates icon "naff", cards blend in on dark mode): the My dates card has a little calendar-page illustration in the brand colours instead of a pencil on a split square; every card (My dates, Next party, calendar cards and plain cards) now has a fine edge, white at low opacity on dark mode with a soft top highlight, and a faint purple edge on light mode (--edge). (v1.12.32)
- The Java version now lives in .java-version (read by every workflow with java-version-file), because GitHub won't let its own Actions token change workflow files. The Android tools check only edits .java-version, the Gradle files and package.json. (v1.12.33)
- The My dates calendar icon is animated: its days change colour one at a time with a small pop, as if being marked, over about 11 seconds each time the home page opens, then settle (WCAG 2.2.2: no endless motion). Nothing moves with reduced motion on. (v1.12.34)
- The daily release now asks App Store Connect whether this version is already in TestFlight, instead of tagging releases (GitHub's Actions token can't push tags that point at commits changing workflows). (v1.12.36)
- Chips with a premium edge: tags, chips and the calendar's named event pills all have a fine edge (white at low opacity on dark, faint purple on light) and a soft top highlight; chosen chips glow. Event pills are now one rounded pill that always covers the event's days and grows into free days after it to fit the name, so names no longer spill off a short pill ("Christmas Day" half on, half off). (v1.12.37)
- The My dates icon animates with SVG <animate> (iPhone's web view didn't run the CSS version): each day changes colour and back in turn, 13 seconds a cycle, 4 cycles, then rests; skipped with reduced motion.
- "Looking…" stuck on Mark's iPhone in the day panel: the phone's calendar never answered. Calls to the calendar now time out (access 60s, events 15s, calendar names 4s and optional) with a plain message and Try again; an empty calendar on a busy day says the mark was made by hand.

## Simpler, batch A (v1.12.38): F1 optional, plain words, pink means busy
- F1 race weekends are off by default and listed last as "Optional" in Show on calendar and Settings (added for a tester who works in F1). Existing people keep whatever they had. Other optional calendars (a football team's fixtures, for example) can follow the same pattern.
- Plain language: "Nominate" is now "Suggest" (Suggest a party, Suggest it and vote, Suggested by), "Layers" is "Show on calendar" (the button reads "Show").
- Pink only means Busy (and the TOGETHER wordmark). Actions, parties and highlights use purple to violet-blue: --grad and --grad-text, Done, Feedback, confirmed parties, party rings, badges, chosen backgrounds and tour dots. BRAND.md updated. Calendar backgrounds people choose are untouched.

## Simpler, batch B (v1.12.39): the home page
- One "What's next" card at the top: the single thing to do now (vote on a party you haven't answered, else add your dates, else invite your group, else pick a date), with a button that goes straight there, and three steps that tick themselves off. It disappears when there's nothing to do. Invite opens the group with the invite panel already open (?invite=1). Members are counted with a Firestore count query (one read).
- The welcome tour no longer opens by itself (the steps replace it); it can still be replayed from Settings.
- "My Get Together" and "Calendars I've joined" are one "My groups" list (yours first, tagged Yours), with Start a group and Join a group buttons underneath. "Calendar" is "group" on the home page and its sheets.
- The Next party card only shows when a party is booked, and the countdown no longer ticks seconds (it updates every 30 seconds).

## Simpler, batch C (v1.12.40): the group screen answers first
- A "Best date" card opens the Dates tab: the top date in words ("Saturday 5 December · All 5 can make it"), a Suggest this date button (opens Suggest a party with that date) and two more good dates.
- One labelled Options button replaces Show, Filters and Zoom: it holds the view (Months or Whole year), Filters and Show on calendar. Months is the starting view (the year overview was too small to read or tap).
- People, not percentages: month cells show free/total (4/5), the legend says Everyone free, Nearly everyone, Some can't, Most can't, and screen readers hear "4 of 5 free". The Get started box is now one line ("Just you so far. Invite your people"), as What's next on the home page covers the steps.
- Moving from Options to Filters waits for the first panel to close, so the Back step doesn't close the new one.

## Simpler, batch D (v1.12.41): marking
- The marking bar is Look, Busy, Free and Part day. Part day asks "When are you free? In the morning / In the afternoon and evening" after a tap or a drag (once for the whole drag). Maybe is still there for any day through Look (the day panel's buttons).
- Repeat, Range and Import sit behind one Add button (a short list), so the bottom row is just Undo, Add and Done.
- The "I'll mark busy days / I'll mark free days" switch has moved into How it works ("Prefer to mark the days you can do instead?"). Busy is the default; people already marking free days keep their way, and the bar puts Free first for them.

## Review leftovers, batch 1 (v1.12.42): reliability
- A full check of all 127 agent review points against the code (scratchpad audit): 47 done, 27 partly, 51 not done, 2 need a real phone. Working through the rest in five batches.
- Double taps: useAction now blocks a second tap with a ref (state updates too late), which fixes two parties from one double tap on Suggest, feedback sent twice and Create group showing success and an error.
- Dangerous confirmations (delete, leave, hand over) highlight Cancel, not the red button.
- Handing a group over asks first, naming the new owner.
- Names with emoji: initials use whole letters and numbers only, so the round badge never shows a broken symbol (unit tests).
- Feedback offline no longer sticks on "Sending...": after 3.5 seconds it says it will send when back online (Firestore queues it).
- A garbled invite link says the link doesn't look right (offline only when the phone really is offline); "You're invited" is purple.
- Long group names are limited to two lines on the group header and cards; the home page starts at the top after creating an account.

## Review leftovers, batch 2 (v1.12.43): look
- Everyone-free days are calm mint with a small star (no dark outline or glow): they're the commonest state, and the Best date card now does the shouting. The endless legend glow is gone (WCAG 2.2.2).
- Busy never relies on colour alone: busy days and the busy half of AM free / PM free have fine diagonal stripes, in the calendar, the marking bar, the Part day choice, Repeat's preview and the key.
- Repeated days: the dark outline is explained in How it works, and screen readers hear "Repeats".
- Tap targets: chips, segmented buttons and small buttons are 44px tall (Apple's minimum).
- Smaller: avatar stack overlaps less so initials show; "Voting closes" is hidden once a party is confirmed; the Settings appearance switch fits a 360px phone (icons drop below 400px); the notification switch is "Birthday reminders" so it isn't confused with the Birthdays calendar marker; the amber notice box is softer with an edge.
- Not done here: making every screen's header the same style and aligned on iPad and computer (bigger; listed for later).

## Review leftovers, batch 3 (v1.12.44): invites and parties
- Invite links now say who they're from and what for (/join/TOKEN?g=Group&by=FirstName; nothing private). The sign in page reads "Mark invited you to Skidz Get Together" before anyone signs in, and the join page says who invited you. "Join calendar" is "Join the group".
- The Parties tab shows a purple badge with how many parties are waiting for your vote.
- One party a day: suggesting a date that already has a party says so and asks for another day (or to vote on that one).
- The Suggest sheet's date ideas show people (4/5, all 5), not percentages.
- Removing someone explains, and then says in a longer toast, that the invite link is new and must be shared again with anyone still to join (the reset itself stays, so they can't walk back in).
- Still open from this area: the "Details and RSVP" link in WhatsApp for non-members and signed-out people, notification switches when the phone has notifications off, and an iPhone check of "Add to my calendar".

## Review leftovers, batch 4 (v1.12.45): sign in and settings
- Sign in: a Show / Hide button on the password, and the Create account hint says a confirmation email will come (optional, and what it's for), so the verification email is no surprise.
- "Delete this account" is no longer on the first "Nice to meet you" screen (it stays in Settings).
- Renaming a group: Enter (or Done on the phone keyboard) saves.
- Camera blocked: the panel explains where to allow it (phone Settings, then The Get Together or the browser) and offers "Choose a photo instead" right there, instead of a dead end.
- Still open from this area: install help tab sizes on the smallest iPhone, feedback when choosing a built-in background and the placeholder tile, a goodbye after deleting an account, the tour's replay text, and Settings being easier to find from Home (the avatar is the way in).

## Review leftovers, batch 5 (v1.12.46): accessibility
- My dates has a "Skip to the marking buttons" link for keyboard users (it used to take about 339 Tab presses to reach them).
- The group's Dates / Parties / People tabs follow the standard keyboard pattern: one Tab stop, Left and Right move between tabs, Home and End jump to the ends.
- The feedback mood picker works with the arrow keys as a proper radio group.
- Left for a bigger piece of work (logged in PROGRESS): moving and resizing a photo before using it; saving My dates day by day so two phones can't overwrite each other; making group deletion a single step; protecting an open app from an update mid-use; ranking holidays lower and counting half days the same way everywhere in the best-date maths; header styles aligned on iPad and computer; the WhatsApp RSVP link for people not yet in the group.

## Friendly invites with the app link (v1.12.50)
- Send on WhatsApp (and Share) now sends: "Hey! I'm using The Get Together to find dates we can all actually make, between everyone's busy schedules. Join "<group>" here and mark the days you can't do (it takes a minute): <invite link>. Or get the app: iPhone: <TestFlight public link>". Android is added in src/lib/appLinks.js once Google's review is through.
- On an iPhone web browser, the invite pages offer "Get the iPhone app" (then Join a group in the app and paste the link; the store app doesn't open web links by itself yet).
- Mark's invite link showed "This site can't be reached (ERR_FAILED)" in Chrome on iPhone a few minutes after a deploy. The service worker's page handler could end with nothing (a removed shell cache, then a failed fetch) and had no catch, which the browser reports as ERR_FAILED. Page loads now never fail: saved shell, else the network, else any saved copy, else a plain offline page. (v1.12.51)

## "Mark free days" only covers the months you've marked (v1.12.53)
- Mark's ODs group had no day everyone was free. A counts-only check showed one person marks free days and had marked just 8 days, so the other 357 days of the year counted as busy for them (the review had warned "Mark free days quietly makes the other 11 months busy").
- Now, for others, a free-days person's blank days are busy only up to the end of the latest month they've marked anything in (a weekly pattern or a cycle covers every month). Beyond that they count as free, like someone who hasn't added dates yet. Their own My dates still shows blank days as busy, with a notice: "You've marked up to the end of December 2026. From January 2027 your groups see you as free until you mark those months too." Unit tests added.
- The counts-only group check (diag-calendar.yml) stays for future "something's wrong" reports; it never prints names, ids or dates.

## Day colours count people, and the soonest week wins a tie (v1.12.54)
- A day is green ("Nearly everyone free") when only one person can't fully make it in a group of 3 or more, as well as at 80% or more. 3 of 4 free was showing yellow at 75%, which looked wrong to Mark.
- Best dates: highest score first, then the soonest week, then Friday and the weekend inside that week. Before, a Saturday two months away beat an earlier Friday with the same score.

## No calendar limit (v1.12.55)
- Mark asked to remove the 3 calendar limit. Anyone can now create as many groups as they like. A hidden cap of 50 per person stays in the security rules (validSlot) purely as a safety net against abuse on the free Firebase plan; nobody should ever see it.
- The slot machinery is kept on purpose: a free and a paid version later is a one-number change (MAX_OWNED in src/store/calendarOps.js and validSlot in firestore.rules).
- "You've created X of your 3 calendars" is gone from the Start a group sheet.
- The profile delete rule still only checks the first three slots (rules can only afford a few lookups); the app's delete plan hands over or deletes every calendar first.

## User group test, batch 1: phone calendar and marking (v1.12.56)
A new kind of review: agents acting as real groups, judged on whether the answers make sense (not on code style). 26 confirmed problems; this batch fixes:
- Phone calendar never finished in the store apps ("Looking…" for ever): a Capacitor plugin was returned from an async function, and plugins answer to "then", so the promise waited on it for ever. Now wrapped, plus a 75 second safety net on the whole read.
- "Add a date range" with Look chosen said "5 days set to undefined" and saved nothing. It now starts on Busy (Free when marking free days).
- Undo in the toast after a range or import undid the wrong change. Each toast now restores its own snapshot.
- Calendar import no longer touches any day you marked by hand. When marking free days it explains that blank days are already busy.
- Afternoon events (ending 1pm to 6pm) import as Maybe, not "free afternoon and evening". Morning events (done by 1pm) stay PM free. Zero-length reminders don't take a day but still show in What's on.
- A slightly slow tap counts as a tap, so tapping a Busy day again clears it.
- What's on says where a mark really comes from (by hand, a party, the weekly pattern, or blank in free-days marking).

## User group test, batch 2: how days are scored and ranked (v1.12.57)
The v1.12.54 "soonest week first" change made things worse: with a normal group the best date became a weekday this week. Tested this time against realistic groups (tests/unit/scoring.test.js "real groups"), not just the one case Mark spotted.
- Best dates, in order: the colour (everyone free, then nearly everyone, then some); days where everyone has actually answered; the score; at least a week away (unless a date range filter is set); Friday and Saturday, then Sunday, then weeknights (Christmas Day and New Year's Day last); then the soonest week. Days most can't do, or nobody can, are never listed.
- The two-per-week limit only spreads days out within the same colour, so an everyone-free day is never swapped for a worse one.
- If the top day isn't green, the banner says "Closest so far" and drops "Also good".
- Days that already have a party aren't offered again as suggestions.
- Best months: only days after today count, months with no good days are left out, and months are ranked by good days left (everyone free counts double), sooner month wins a tie.
- Words come from people, not percentages: "Half can make it", "Most can't make it" only when more than half are busy, "Nobody busy, some maybes". Part days say "PM free" or "AM free" instead of "maybe". The grey colour is now "Many can't".
- Marking free days: blank days count as busy only in the months where you've marked a free day (busy marks and busy patterns don't count, as blank is already busy). One mark in July no longer makes January to June busy, and an old "busy every Tuesday" doesn't make the whole year busy.
- People who haven't answered for a day still count as free, but every line says so ("All 4 can make it (2 haven't added dates)"), the day sheet says "Hasn't added dates for March yet", and days where everyone has answered rank first.
- Chips say "free" for a group of one, not "all 1".

## User group test, batch 3: parties and Home (v1.12.58)
- A confirmed party's own day no longer turns grey in its own group: people going are free there (withOwnParties, using the party layer so it never changes which months a free-days marker has filled in). Their other groups still see them busy. "Suggest" is hidden on a day that already has a party.
- Moving a party to a new date asks first, then clears everyone's replies and puts it back to a vote (the rules allow the organiser or an admin to clear replies only while changing the date). A confirmed party being edited without a date change has no deadline to fill in, and a party can't be moved into the past.
- Voting deadlines are UK days (23:59 Europe/London), shown as UK days, so friends abroad see the same closing day and editing from abroad no longer shifts it. Untouched deadlines are kept as they were when a party is edited.
- "Vote now", the Parties badge, the group card count and "Voting is open" only count parties that are really open (suggested, not passed, deadline not gone). Late joiners can say they're going to a confirmed party after voting closed (rules updated). "Back to voting" reopens voting until the day before the party if it had closed.
- Past parties say "It happened", with no share or calendar buttons and no confetti; the list tags them "Happened".
- The Home countdown stays until the end of the party's day, so "It's party time!" shows. hr/hrs and min/mins. Group cards say "Party Fri 11 Dec" (or "today") instead of a day count that could disagree with the countdown, and never show a party that has passed.
- "What's next" opens the group with the most people (not always your own empty one), and "Invite your group" only ticks once one of your groups has someone else in it.
- Screens left open overnight move on to the new day at midnight and when the app comes back to the front (useToday).

## Every open agent recommendation actioned (v1.12.60)
Six check agents re-tested all 84 open points against the app (27 were already done), then fix agents worked through the other 57 area by area. Full notes per item: the fix agents' logs, summarised here.
- Best dates: Christmas Eve, Christmas Day, Boxing Day and New Year's Day go to the back when they only look free because people left them blank (a day marked Free on purpose keeps its place; New Year's Eve is a real party night so it isn't moved). Best months rank by the share of days that work, and only show when at least half the group has added dates for them.
- Honest counts: "Based on 3 of 4 people · 1 hasn't added dates for these days". A day where everyone who answered is free but some haven't says "1 of 2 free, 1 hasn't added dates", never "All 2 can make it".
- Filters: Any time / Daytime / Evening (AM free counts for daytime, PM free for evening), and any mix of weekdays ("Fridays and Saturdays") instead of a weekends switch. Old saved filters still read correctly.
- Repeats can have an end date, and the Repeat sheet says changes save as you go.
- My dates in free-days marking: months you haven't touched show "Not marked yet" (dashed outline), matching what your groups see.
- Two phones: My dates saves change by change, so two phones never overwrite each other's marks.
- Deleting a group starts with one step that closes it (invite revoked, no new members or parties), so it can never be left half done; the daily job finishes any that stall.
- App updates keep the previous version's files for one more version, so an open app can't break mid-use; a failed load offers Update now.
- Party links in WhatsApp work for people signed out or not yet in the group (sign in, then land on the party; or join first). Invite pages say who started the group. A dead or garbled invite link says so before sign-up (invites can be read by anyone holding the 24 character code; they only hold the group name and the owner's first name).
- Party countdowns use UK time and say "UK time" on phones set elsewhere.
- "Add to my calendar" in the store apps opens the phone's own add-event screen (no calendar permission needed on recent iPhones and on Android).
- Photos: move and zoom before using; what you frame is what people see. Closing a sheet with unsaved changes asks first.
- Accessibility: arrow keys move between days (one Tab stop per month), the marking buttons come straight after the header, spoken names match the screen, controls are at least 44px, pinch zoom works, text contrast fixed, short or magnified screens keep the calendar visible, toasts never cover Done.
- Smaller: shorter tour, show password, settings gear on Home, aligned headers on iPad and computer, bank holiday substitute days named properly, background picker feedback, goodbye message after deleting an account, removed people told which group, invite link re-share after removing someone.

## Beta round 1 fixes (v1.12.62)
22 problems confirmed by beta round 1 (docs/BETA_ROUNDS.md). One line each:
- Item 2, one honest count everywhere: a day where some people haven't added dates is never "Everyone free", "all 3", "3/3", "100%" or starred. It gets its own look, "Nobody busy so far" (pale mint with a dashed mint edge, no star; the key shows it only when such days exist), and one count everywhere: "2/3 +1?" (2 of 3 free, plus 1 who hasn't added dates), in words "2 of 3 free, 1 hasn't added dates". Used in the Also good and Suggest chips, the calendar cell and its spoken name, the Top 5 badge, the day panel (big number, and a separate "Haven't added dates" list under Free, Maybe and Busy), Best months and the party page (which no longer shows a percentage). "All 3" and the star only appear when everyone has actually said they're free. People who haven't answered still count as free in the score, as the brief says; they're just never called free.
- Item 3, how far ahead someone has answered: people who mark busy days have answered up to the end of the latest month they've marked anything in (busy, maybe, part day or a Free mark), or the month a weekly pattern with an end date stops. A weekly pattern with no end answers every month. Party days the app adds don't count. This is the busy-days twin of freeCoverage for people who mark free days. Known gap: someone who marks busy days and is free for a whole month can only show they've checked it by marking something in that month or a later one. A "checked up to" button would need a new saved field and rules change, so I left it for a later batch.
- Item 3, ranking best dates: days are ranked first by what people have actually said (the colour and score counting people who haven't added dates as not free), then by the colour shown, then fewer unanswered, then the score, notice, Friday or Saturday, and the soonest week. So a December day 14 people filled in beats an April day nobody has, and a day with 2 sure and 1 busy beats a day nobody has filled in. Tested with the organiser's group of 18 (Top 5 now all December to March, each "1x of 18 free, 4 haven't added dates") and the parent's free-days group (top 4 are the December and January days everyone marked).
- Item 3, Best months: months at least half the group have added dates for always come before months that only look free, then the share of days that work (a day where everyone who has answered is free counts double a nearly-everyone day), weighted by how many have answered the month. Wording: "28 days nobody's busy so far · 2 nearly everyone · 2 of 3 have added dates", and the months few have filled in stay under "N more months look wide open, but fewer than half the group have added dates for them yet".
- The "X of Y have added dates" bar now counts people who have answered for at least one day still to come, the same idea of answered as the day counts (it used to count anyone with any mark, so it said 15 of 18 next to a card saying 4 haven't).
- Item 4, party days against hand marks: in your other groups, Going to a confirmed party now beats a Maybe, a part day, and a Free mark when you mark free days (there Free is routine). Might go beats a part day and that kind of Free mark. When marking busy days, a Free mark on a party day can only be freeing it up on purpose, so it stays (a known edge: a Free override of a weekly pattern made before the party also stays). Your own My dates still shows what you marked.
- Item 6, Can't on the group's own party: in the party's own group the reply is what counts on its day: Going is free, Might go is maybe, Can't is busy, whatever else is marked. Kept in a layer of its own that is never saved, so their other groups and the months a free-days marker has filled in are untouched. The day panel notes "Going to", "Might go to" or "Can't make" the party.
- Item 11, words always agree with the colour: grey days say "Many can't make it", "Most can't make it", "Half can make it", "Nobody sure yet" (everyone Maybe) or "Only free for part of the day"; amber days say "Some can't make it", "Nobody busy, some maybes" (real Maybe marks only) or "Some free for part of the day" (AM or PM free, not maybe). Green days with people still to answer say "Nearly everyone free so far". A unit test runs every mix of four people and checks each label belongs to its colour. Note: by the brief, people who haven't answered count as free for the colour, so 1 free, 1 busy and 1 unanswered is still green; the words and "1/3 +1?" make that plain.
- Item 12, switching to marking free days with a busy "some weeks" rota: the rota turns round (busy 3 weeks then free 1 becomes free 1 week then busy 3, starting after the first busy weeks), so the same days stay free; the switch message says so. A rota with no free weeks left before its end date is dropped. Old busy patterns left in free-days mode (from before this fix, or "busy every week") now say "Busy every week, set when you marked busy days" with "Remove this pattern" (and "Free on the weeks off" for a some-weeks rota) instead of "Busy for 3 weeks, then busy for 1 week".
- Item 5, one rota on every weekday lines up: a new "some weeks" pattern starts on that weekday in the current Monday to Sunday week (even if that day has passed), and if another weekday already has a rota it copies its weeks on and off and stays in step with it. Setting 3 on, 1 off on every day now gives one week off, Monday 21 to Sunday 27 December.
- (1) Shared phone or iPad: the Join card now says "You'll join as [photo] Name" above Join the group, with "Not you? Use a different account" under it. That asks first ("This signs Pat out on this device..."), signs out (which clears the device as usual), then reopens the same invite (or the party it came from) on the sign in page, so the right person can sign in or sign up and join as themselves. Chose a confirm step because signing someone else out of a shared device shouldn't be one accidental tap.
- (7) The party WhatsApp link now carries the group's invite code (?j=, the same code as the group's own invite link, plus the sharer's first name). Someone not in the group goes: sign up, then Join (which says "Join to see "Summer bash" and say if you're going"), then straight on to the party. Members just see the party. The message now has one link and says "Not in Skidz yet? The same link lets you join first." Nothing new or private is added: the code was already in the same message, calendar entries ("Add to my calendar", Google Calendar) still use the plain link without the code, and joining is still checked by the security rules against the group's current code, so a reset invite stops working on old party links too (checked in the browser: "This invite has expired"). No rules change. Party links shared before this version keep working, and the "not in this group" page now says to tap the message's "Join here first" link.
- (17) Home: while your own group is just you, it's listed after the groups you've joined, so a friend who joined Olive's group sees that first. "Invite your group" only ticks when one of your own groups has someone else in it. People who have only joined get the steps "Join a group" (ticked), "Add your dates", "You're all set", and What's next disappears once their dates are in. Member counts are remembered on the device so the order is right straight away. Went with re-ordering rather than hiding the empty group as a small link, so nobody loses sight of their own group.
- (19) Straight after joining, the dates bar no longer shows "Edit my dates" under the welcome card's "Add my dates"; it comes back once you've added dates.
- (9) Creating or joining a group on a weak signal no longer greys out for ever. The checks before it (free slot, the invite) give up after 8 seconds with "This is taking a while. Check your signal and try again." and the button works again. If the checks get through but the save doesn't, it stops waiting after 8 seconds, opens the new group and says "Created on this phone. It will finish setting up when your connection is back." (joining: "You've joined on this phone. The group will open properly when you're back online."). Fully offline still says "You need to be online to do that." straight away. A queued join shows the group loading until the signal is back, as the group's details aren't on the phone yet; that's what its message says, so it was kept rather than sending people home.
- (10) Invites to people in the app no longer hang offline. Chose the "save it and say so" option rather than refusing offline: the invite is kept on the phone and sends when the signal is back ("Saved on this phone. The invite will send when you're back online."), the box clears and the person shows as Invited. If one was already waiting, the server quietly keeps that one, which comes to the same thing for the friend, so nothing misleading is said.
- (13) Suggesting, editing and confirming a party offline now say "Saved on this phone. Your group will see it when you're back online." (confirm: "...will hear it's on when you're back online.") instead of "Everyone can vote now". nominateParty returns { id, saved }; updateParty and confirmParty already returned it.
- (14) My dates' "Saved offline" turns into "Saved" by itself once the server has the changes (waits for Firestore's pending writes), no extra tap needed. Works for no signal and for one-bar signal.
- Also: settle() moved to src/lib/settle.js (profile.js still exports it) so it can be tested. When the phone knows it's offline it no longer waits 3.5 seconds before saying "saved on this phone", and a save refused after it stopped waiting no longer shows as an uncaught error. New inTime() gives up on slow reads with a plain message. Tests: tests/unit/offline.test.js.
- 8 (focus escaping a pop-up): when a pop-up opens with focus on itself, Shift+Tab now wraps to its last button instead of reaching the hidden page behind (src/ui/kit.jsx). Checked with real Tab and Shift+Tab in the day panels in My dates and in a group. Decided against making the whole page "inert" while a pop-up is open, because the toasts (with their Undo buttons) live in the page and would stop working.
- 15 (unexplained rings, party ring like the focus ring): the key under a group's calendar now has "Party" (purple ring, shown when a party is on the calendar) and "Best dates" (sun ring, shown in month view when there are picks). Keyboard focus on a day is now a thick outline in the text colour (dark on light, white in dark mode) with a gap, so it can't be mistaken for the purple party ring, the sun ring or the sky selection. Called-off parties no longer get a party ring.
- 16 (tour loses your place): closing the tour (Escape, Skip or Let's go) puts focus back on "Replay the tour".
- 18 (web day panel about phone apps, "Marked as Free" on a blank day): on the website the "In your phone calendar" block is gone; the Busy, Maybe and Free choices sit straight under the date in the store apps too. A blank day says "Not marked (counts as free)" (or "counts as busy" when marking free days), and pattern or party days say where the mark comes from (src/lib/dayMark.js, unit tested).
- 20 (faint Show and settings heading): the password Show button uses the accessible accent colour (6.3:1 light, 8.5:1 dark) and is read out as "Show password" / "Hide password". "What to be told about" is no longer dimmed when notifications are off (8.2:1 light, 9.6:1 dark); only the locked switches are.
- 21 (small tap sizes): below 390px wide the month card reaches 6px into the side margin and the day gaps tighten, so days are 45px at 360 wide (47px at 375). At 320 wide 44px isn't possible with seven columns; days are about 42px there, well above the 24px accessibility minimum. "How it works" is now 44px tall.
- 22 (broken sentence): How it works now ends "Add has repeating patterns and date ranges." on the website ("..., date ranges and your phone calendar." in the store apps).
- The best date card says "Best date so far" while some people still haven't added dates for that day.

## Beta round 2 fixes (v1.12.65)
28 problems confirmed by beta round 2 (docs/BETA_ROUNDS.md). One line each:
- Item 5 (a day looked better after someone said Busy): a day is only green ("Nearly everyone free") when at least half the group have actually said they're free. If it's only green because of people who haven't added dates, it's amber, "Some can't make it" (0 of 4 free, 1 busy, 3 haven't added dates was solid green; it was pale "No dates added yet" before she answered). A unit test runs every mix of up to 5 people and checks that answering Busy or Maybe never raises a day, and that a day nobody is sure about is never green or called free. This changes one beta round 1 call: 1 free, 1 busy, 1 not answered (of 3) is now amber, not green. "Nobody busy so far" (pale, dashed) still ranks above green, as before.
- Item 8 (a Maybe filled in a month): only a Free mark fills in a month for someone marking free days (and a weekly Free pattern fills in every month). Busy, Maybe and part days are marks of their own and change only their own day, so a Maybe on Mothering Sunday no longer makes the rest of March busy. The words say so where it matters: the day panel ("Mark this day Free and the rest of the month counts as busy. Busy, Maybe or a part day changes only this day."), the My dates notice and the "Not marked yet" note on each month. Importing from the phone calendar can now bring Maybe and PM free days into a month not filled in, as they no longer fill it.
- Item 6 (switching to free days made the whole year busy): only Free patterns made while marking free days fill in months. A Maybe or part day pattern doesn't, and nor does a rota carried over by the switch. So a weekday shift rota or "Maybe every Tuesday" leaves the weekends as "hasn't added dates yet" after switching, as the dialog says.
- Item 7 (rotas changing meaning when switching): switching now keeps every mark and pattern, and a "some weeks" pattern writes down what its off weeks were (a new optional letter "o" on the pattern; the rules allow only a status letter there). A busy 3 weeks in 4 rota stays "busy 3 weeks, then free 1 week" in both ways of marking, a PM free rota keeps its free week, and switching back removes the note, so busy to free to busy (and free to busy to free) gives back exactly what was there. Unit tested as round trips for busy, Maybe, PM free, AM free and every-week rotas, with and without end dates, plus Free marks and weekly Free days. Free marks and Free patterns are no longer cleared when switching to busy days (they change nothing there, but come back into force if you switch back). A Maybe or part day rota made while marking free days now has busy off weeks, as its sentence says, even in months not filled in yet.
- Item 7 (the dialog): the switch asks every time, both ways, and says plainly what happens: what a blank day will mean, which months are already filled in by a Free mark, each repeating pattern in words grouped by weekday ("Every day: busy 3 weeks, then free 1 week"), that all marks stay, and that switching back puts everything as it was. No more "7 free marks".
- Item 7 (old patterns): a busy rota left over in free-days marking still offers "Free on the weeks off", which now keeps the rota and makes its off weeks free (instead of turning it into a free rota that filled in every month). Free patterns left over while marking busy days say "Free every week, set when you marked free days. While blank days count as free it changes nothing, and it's kept in case you switch back." with Remove. Known gap: people who switched before this version with a busy rota have the old turned-round free rota, which still fills in every month; it can't be told apart from one made on purpose, so it's left alone.
- Item 20 (Best months): a month everyone has added dates for now always comes before one only part of the group has filled in, then months at least half have, then the rest. A "nobody busy so far" day counts the same as a nearly-everyone day (it counted double, like an everyone-free day). Unit tests: the parent's group (December, 4 of 4, beats February, 2 of 4) and a 4-of-4 month of mostly 3 of 4 days beating a wide-open 2-of-4 month. Real groups tests still pass; one setup was changed (see below).
- Item 23 (end date dropped): when a "some weeks" pattern has an end date, the start dates offered stop at that end date, so picking one can't quietly switch it to "No end date". Logic unchanged (setCycle still ignores an end date before the start, as its test says).
- Item 14 (re-import left old busy days): the store apps now remember which days an import marked, in a private record only you can read (users/{uid}/private/imported: dates and status letters only, never what the events were; rules and rules tests added; it's deleted with the rest of your private data). Importing again lists "Nothing on now: clear these?" for imported days with nothing on them any more (ticked, can be unticked), updates imported days whose status changed ("Maybe (was Busy)"), and never touches a day you changed yourself (it drops out of the record). One button does it ("Mark 3, clear 4"), the toast says both, and Undo puts the days and the record back. Chose a private Firestore record over the phone's own storage so it works across phones and reinstalls. The sheet's promise now matches: "days brought in before are updated, and any with nothing on now are offered for clearing".
- Item 25 (wording): the website's import sheet now says "For now, tap days, drag across a range, or use Add for a repeating pattern or a date range." Both sheets say "Only whether you're free will ever come across / is saved", since Maybe and PM free come across too.
- scoring.test.js "real groups: a green day beats an amber one with the same percentage": a and b only had December filled in, so Sat 30 January was 1 sure free of 4 (2 not answered), which item 5 makes amber. Gave a and b a February mark so the test still checks green beating amber at the same percentage.
- scoring.test.js "beta round 1: busy and not answered on the same day": 1 of 3 free, 1 busy, 1 not answered is now amber "Some can't make it" (item 5), not "Nearly everyone free so far".
- scoring.test.js scoreDay tests "counts members with no dates as free", "3 of 4 free is green", "a maybe stops it being everyone free": these had nobody (or only one person) actually saying free and expected green. The first now expects amber; the other two give the others some dates so they still test what they say.
- Switching tests ("switching back to busy days drops free-only marks", "busy mode behaves as before", "free every other Friday", "beta round 1: a busy rota becomes free on its week off", availDiff "switching to free days and back") now expect Free marks and patterns to be kept and rotas to keep their off weeks with "o" (items 6 and 7). The import test now expects a part day to be importable into a month not filled in (item 8).
- Privacy policy: the importing section now mentions the private note of which days came from an import (dates only, only you can see it, deleted with your account).
- Item 1, invites can't pretend: the rules now insist an in-app invite carries the group's real name and the sender's own name in that group (and refuse invites to a group being deleted); rules tests try the spoof. Home's invite card reads the group's real name and "Started by ..." from the group's own invite record (what Join actually joins), and the "You've joined" message and the push from the scheduled job use the real names too. Names people choose for themselves can still be anything, so the card always shows who started the group.
- Item 2, deleting an account takes its invites: in-app invites sent by me or to me are deleted with my account, and the weekly sweep deletes any left from accounts or groups that have gone. Handing a group over now writes the new owner's name onto the group's public invite page first ("started by Dee"), then leaves.
- Item 3, other groups can't tell a busy day is a party (the real fix, not a reword): the copies of my dates my groups can read no longer carry a party layer. Party days are folded into the ordinary day marks as plain Busy or Maybe, exactly as they read before; only my private master copy remembers they came from a party (src/lib/partyFold.js). The rules refuse a party layer in a group copy, so older versions can't put it back (an older app version joining a group while going to a party is refused until it updates). Each phone rewrites its old copies once. Join's "They never see why" is now true as it stands, and the privacy policy says they see an ordinary Busy or Maybe.
- Item 3, checked against free-days marking: folded Busy and Maybe never fill in a month (only Free does). One case did change coverage: a party on someone's only Free day of a month. There the Free mark is kept in their groups' copy, so the rest of the month stays busy instead of turning to "hasn't added dates" (one day showing Free beats a whole month looking open).
- Item 3, known trade-off: for someone who marks busy days, a party day later than anything they've marked now reads like a Busy day they marked by hand, so their other groups count them as having filled in up to that month (and someone with no dates of their own no longer shows as "hasn't added any dates" there). Any marker that kept the old behaviour would tell people it's a party, which is what the brief promises they never see.
- Item 9, busy days come off when parties change: moving a party, sending it back to a vote, calling it off and deleting a group each leave a request for the 15 minute scheduled job (one per group can be waiting), and removing someone already did. The job works out party days again from the parties themselves for the people affected (members, plus people whose list still has a deleted group) and writes them the same folded way, with the admin SDK on GitHub Actions: free plan only, no Cloud Functions. It also does it when a party is confirmed, so people going are busy elsewhere without opening the app. Each person's own phone still does it too, as before.
- Item 9, the party's own group: a reply to a party still being voted on now counts on its day in its own group (Going is free, Might go is maybe; Can't leaves their marks alone), so a party sent back to a vote never shows someone as Going and busy at once. The party page's "From the calendar" line uses the same rule.
- Item 18, deleted groups: deleting a group deletes the in-app invites I sent for it, and the app hides (and tidies away) any invite whose group has closed or whose link was reset, so nobody is offered a Join that can't work; the job also deletes invites to a deleted group. People in a group its owner deletes are told "Eve's Get Together was deleted by its owner." and the old link says the group was deleted (removals keep their own wording; when the phone can't tell which, it says both, as before).
- Item 24, handed a group: the new owner is told once, on each phone: "Alex handed Alex's Get Together to you. You run it, and can rename it." with a Rename button that opens the group's settings, offered when the group is still named after someone else's Get Together. (When the old owner has deleted their account the phone may no longer know their name: then "Alex's Get Together is yours now.")
- Toasts with a button keep the button inside the toast on narrow phones (it was pushed off the edge by long messages).
- Item 10, one "today" for parties: parties are UK events, so everything about them goes by the UK date (new ukTodayYmd() and useUkToday(), which moves on at UK midnight): whether a party has happened, whether you can still reply, "Voting closes ... (today)", the earliest date and default deadline in the Suggest and Edit forms, Back to voting's new deadline, the Parties tab's upcoming and past lists, the Parties badge, Home's group cards and Vote now. Home loads parties from the day before the earlier of the UK date and the phone's date, so a party that is today in the UK still shows on a phone that has already reached tomorrow. Checked in the browser with a Sydney phone at 1am on 2 December (UK still 1 December): the party for 1 December says "Up for a vote", "(today)" and "Voting closes Tuesday 1 December (today)", like the London phone. Marking your own days (My dates, the calendar grid) still uses the phone's own date, as those are your days.
- Item 11, two phones: the Edit party form now sends only the boxes you changed against the party as the form opened, so changing the place on the iPad no longer moves a party back or clears replies. If the party changes on another device while the form is open, boxes you haven't touched pick up the new details and a note says "This party was just changed on another device. Its new details are filled in here; anything you've edited is kept." Saving with nothing changed just closes the form.
- Item 12, an admin moving someone else's party: the organiser stays down as Going and the admin isn't put down as Going (they reply on the new date like everyone else). A party whose organiser has left starts the new date with no replies. The security rules now also allow a move to keep just the organiser, only as Going (tested). The Move dialog says who stays down as Going ("Fred stays down as Going, as it's their party.") and that everyone will be told.
- Item 16, telling people: the scheduled job now pushes "Moved: ..." when a party that people were told about moves (under "Party confirmed" if they'd been told it was on, otherwise "New party suggested"), "Not confirmed yet: ..." when a confirmed party goes back to voting, and "Called off: ..." when a party people were told was on is deleted. It remembers what people were last told (date, and whether it was on) in the party's notify log, so each goes once. Back to voting and Delete now write requests to the existing outbox; the delete request carries the party's title and date because the party has gone by then. The rules only accept that request in the same step as the delete, from the organiser or an admin; the title and date are checked for shape, not matched to the party, so a delete saved offline while someone renamed it still goes through (the organiser could already put any title on the party itself). A suggestion that's withdrawn before it was ever confirmed gets no "called off" push. Back to voting now asks first: "Back to voting? ... everyone in Skidz will be told it's back to a vote. Replies are kept."
- Item 17, "Last call" for a confirmed party: the reminder only goes for a party still up for a vote, with the same deadline, still ahead, and a party day not yet past. Confirming a party (or any later request for it) removes its waiting reminder; going back to voting sets it again. Dry run on the emulator: a confirmed party with a due reminder gets nothing; an open one still gets "Last call".
- Item 19, Home's countdown: skips parties you've said Can't to and counts down to the next one you haven't ruled out (Going, Maybe or not answered yet).
- Item 27, party cards: "Your vote needed" now shows on exactly the parties the Parties badge and Vote now count (up for a vote, still open, no reply from you). A confirmed party you haven't answered says "Are you going?" instead.
- Tests: tests/unit/partiesUk.test.js (UK today in London, Sydney, New York and Kiribati time zones, form edits, moves, countdown, card prompts) and tests/unit/partyNews.test.js (which follow-up push, Last call, wording); rules tests for the organiser-kept move and the called-off request.
- Item 4 (saving the profile on one device put back a name changed on the other): the profile form now only sends what was changed since it opened (src/lib/twoDevices.js profileChanges; saveProfile writes only the fields given, to the profile and each group's member copy, and writes nothing when nothing changed). Also, while the sheet is open, the boxes you haven't touched follow a change made on your other device (followProfile), so the iPad shows the iPhone's new name instead of the old one; a box you've edited keeps your edit, and saving it wins. A first profile (no name yet) still saves everything. Checked with two browsers on one account: iPhone renames to "T", iPad's open sheet shows "T", iPad adds a birthday and saves, iPhone still shows "T".
- Item 13 (dates marked offline never reached a group joined on the other device): each device now checks a group's copy of your dates against your master copy the first time it sees that group on your list (a group joined anywhere, or every group once, the first time this version runs on a device). It first waits for its own unsent changes to reach the server (waitForPendingWrites), reads the copy and then the master from the server, and writes only the differences (days, weekly and some-weeks patterns, the way you mark) with mergeFields (startCopyCheck in src/store/calendarOps.js, healChanges in src/lib/twoDevices.js). Cost: two reads per group, once per device, plus a write only when something was missing. Chose "when a new group appears" over "whenever the master changes": the device whose change missed a group is always the one that later sees that group as new (its sends wait for signal, and so does its view of the list), so both devices checking each new group closes the gap, while listening to the master would cost reads on every save. Groups checked are remembered per device (localStorage, cleared on sign out); leaving a group forgets it, so rejoining checks again. With no master copy (never marked anything) nothing is touched. Checked in the browser: iPhone offline marks 18 to 20 December busy, iPad joins Sam's group, iPhone comes back online, Sam sees Twin busy on 19 December.
- Item 21 (Undo on one phone wiped a change made since on the other): each change remembers what it wrote, and Undo only puts a day or pattern back while it still holds that value. If the other device has changed everything since, Undo says "Changed on another device, so there's nothing to undo."; if only some, it undoes the rest and says "Undone, except one change made since on another device." Same for the Undo in toasts. Checked: iPhone Busy on 21 December, iPad changes it to Maybe, iPhone Undo leaves Maybe; Undo of the phone's own untouched change still works.
- Item 26 (Appearance in Settings showed the old choice): the selected Appearance button now reads the choice saved on the account (profile.theme), falling back to this device's remembered one, so it follows a change on the other device straight away (themeShown). Checked: iPhone picks Dark, the iPad's open Settings shows Dark selected.
- Tests: tests/unit/twoDevices.test.js (13 tests).
- (15) iPhone calendar import now leaves out invitations you've declined, the same as Android: the plugin finds you among the event's attendees (isCurrentUser) and skips the event if your participationStatus is .declined. Only your own reply is used; nothing about other guests is kept. Not built or run here (no Xcode); needs checking on a real iPhone with a declined Google or Exchange invite. The privacy policy's import paragraph now says the app checks whether you turned an invitation down. Please also change DECISIONS.md line 166 "(on Android) invitations the person declined" to "invitations the person declined" (both phones now).
- (22) A group is always called a "group" on screen; "calendar" is kept only for the phone's own calendar and the calendar grid itself (Show on calendar, Calendar layers, Skip to the calendar). Changed: Group settings, Leave group, Delete group, "You own this group", "This deletes the group for everyone", "Group deleted.", "Group created.", Join a group (page title), Back to the group (called-off party), "People already in the group" (invite reset), "the group has gone" (expired invite), "People you share another group with", "the group comes alive", the Delete my account sheet (only admin of this group / these groups, open the group, leave every group, N groups have nobody else in), "Hand over or delete the groups you run first", "Please give your group a name", "no longer in the group", "Only the owner can delete this group", "People in your groups get a reminder" (birthday), "Your other groups only see Busy" (party day panel), the party page's "From everyone's dates:" (was "From the calendar:"), the dates reminder push ("helps your groups plan"), screen reader labels (Opening group, Group settings, Group sections), and the privacy policy (other groups, which group, Groups and parties, members of a group, leave a group, a copy of your groups and dates). The Settings layers hint now says "Small markers on the calendar, in My dates and in every group". A new test (tests/unit/wording.test.js) fails if any of the old group-meaning "calendar" phrases come back. Not changed: STORE.md's test checklist for Mark still says "Your calendars and dates" and "In a calendar"; that's a doc, not the app.
- (28) Home with no groups shows one Start a group button (in the "No groups yet" card) and one Join a group button under it. Chose hiding the second Start button rather than turning the card's button into Join, because starting a group is the main next step and the card already explains both options.
- Older app versions (before v1.12.65) can no longer save party days into group copies, because the rules now refuse a separate party list there; they need updating. Acceptable while in beta.
