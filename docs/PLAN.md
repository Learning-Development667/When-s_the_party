# The Get Together: build plan

Shared availability calendar PWA by Mark 1 Apps Ltd. This is the working plan: phases, data model and security rules design.

## 1. Stack (all free, Firebase Spark plan)

| Piece | Choice | Why |
|---|---|---|
| App | Vite + Preact + signals, plain CSS | Tiny bundle, fast on mobile, no paid services |
| Hosting | Firebase Hosting (static) | Free, gives `/__/firebase/init.json` so no config file to edit |
| Sign in | Firebase Auth: Apple, Google, email + password | As briefed |
| Data | Firestore with offline cache | Works offline for viewing |
| Push | Firebase Cloud Messaging, sent by a GitHub Actions cron job | No Cloud Functions needed |
| Images | Resized in the browser, stored as base64 in their own Firestore docs | No Firebase Storage needed |
| Scheduled jobs | `.github/workflows/scheduled.yml` + `scripts/jobs` (firebase-admin) | Free on a public repo |
| Deploy | `.github/workflows/deploy.yml` on every push to main | Mark never needs a command line |

Version: single source is `package.json`. Vite injects it into the loading screen and Settings.

## 2. Phases

| Phase | Version | Scope |
|---|---|---|
| a | 1.0.0 | Project setup, PWA shell, brand, animated splash, sign in, profile |
| b | 1.1.0 | Calendars, invites (link + QR), admin tools, security rules and emulator tests |
| c | 1.2.0 | Availability entry (tap, drag, repeat), year view, scoring |
| d | 1.3.0 | Best months, top 5 dates, filters |
| e | 1.4.0 | Overlays: F1, bank holidays, special days, birthdays |
| f | 1.5.0 | Parties, votes, confirm, celebration, .ics, WhatsApp |
| g | 1.6.0 | Notifications (FCM) and the GitHub Actions jobs |
| h | 1.7.0 | Settings, delete account, tour, polish, SETUP.md |
| review | 1.7.x | Independent review and fixes |

## 3. Data model (Firestore)

```
users/{uid}                      private to the user
  displayName, birthday {d, m}, birthdayKey "MM-DD", photoV
  calendarIds [calId]            calendars I belong to (self-healing list)
  homeCalId                      my own Get Together, made on first sign in
  notify {partyNew, voteClosing, partyConfirmed, birthdays, nudges}
  overlays {f1, bankHolidays, special, birthdays}
  theme "system" | "light" | "dark", tourSeen
  fcmTokens {tokenId: {token, ua, at}}
  datesUpdatedAt, lastNudgeAt (written by the cron job)
users/{uid}/private/photo        {data: dataURL 256px}
users/{uid}/private/availability {days, repeat, auto, updatedAt}  master copy of my dates (auto = days I'm at a confirmed party)
users/{uid}/owned/{1|2|3}        {calId}  one slot per calendar I created (max 3), freed only when that calendar is deleted

invites/{token}                  {calId, calName, createdAt}  get only, never list; reset invites stay as {calId, revoked: true}

calendars/{calId}
  name, ownerId, ownerSlot, createdAt, inviteToken
  background {type: "gradient" | "builtin" | "custom", id, v}
calendars/{calId}/members/{uid}
  uid, displayName, photoV, birthday {d, m}, role "admin" | "member"
  joinedAt, inviteToken
calendars/{calId}/photos/{uid}       {data, v}  profile photo copy for this calendar (v = version, so it is only re-downloaded when it changes)
calendars/{calId}/availability/{uid} {days {"YYYY-MM-DD": "b"|"m"|"e"|"f"}, repeat {"0".."6": "b"|"m"|"e"}, auto {"YYYY-MM-DD": "b"|"m"}, updatedAt}
calendars/{calId}/assets/background  {data: WebP dataURL under 300KB, v}
calendars/{calId}/parties/{partyId}
  title, date, time, place, details, voteDeadline, status "proposed" | "confirmed"
  createdBy, createdAt, confirmedBy, confirmedAt, votes {uid: "going"|"maybe"|"cant"}

public/f1, public/bankHolidays   written weekly by the cron job, readable when signed in
outbox/{calId_partyId_type}      {type, calId, partyId, by, at}  write only; the cron job sends the push
outbox/{calId_uid_member_removed} {type, calId, uid, by, at}     write only (admins); the cron job tidies that person's votes away
reminders/{id}, notifyLog/{id}, birthdayLog/{id}   server only (cron job bookkeeping)
```

Notes
- Availability only ever holds a status letter. There is no field for a reason anywhere.
- Birthdays hold day and month only. The rules reject any other key, so a year can never be stored.
- My dates are entered once and mirrored to every calendar I am in (one atomic batch).
- Statuses: `b` busy, `m` maybe, `e` evening only free, `f` free (only used to override a repeating day).

## 4. Security rules design

Principles
1. Default deny. Every path is listed explicitly.
2. Membership is the gate: `exists(calendars/{calId}/members/{uid})`. Admin is `role == "admin"` on that doc.
3. Calendars can never be listed, only fetched by a member. Invites can only be fetched by exact token.
4. Limits live in the rules, not the UI.

Key rules
- **3 calendar limit**: creating a calendar needs a batch that also creates `users/{uid}/owned/{slot}` where slot is 1, 2 or 3 and points at the new calendar. Slots cannot be updated, only created with a brand new calendar and deleted once that calendar no longer exists. Handing a calendar to someone else does not free the slot, so the limit can't be dodged by passing calendars between accounts. Three slots means three calendars.
- **Every field is typed and sized**: dates must be real date keys with a one letter status, images must be plain base64 data, timestamps must be timestamps, and unknown fields are refused.
- **Creator is admin**: the same batch must create the creator's member doc with `role: "admin"`.
- **Joining**: a user can create their own member doc with `role: "member"` only if the `inviteToken` they send equals the calendar's current `inviteToken`. Resetting the invite changes that field, so old links stop working at once.
- **Members**: can edit their own profile copy, photo and availability, and can leave. They cannot change their role.
- **Admins**: can change roles, remove members (and their photo and availability docs), rename, set the background, reset the invite and delete the calendar.
- **Parties**: any member can nominate. Members can change only their own vote and only before the deadline. The organiser or an admin can edit, confirm or delete.
- **Outbox**: members can ask for a push for a real party in their own calendar, under a fixed id, so each party can only have one request of each kind waiting. Nobody can read it from the app.
- **Non-members**: can read nothing in a calendar. Proven by emulator tests in `tests/rules`.

## 5. Scoring

- Per member per day: free 1, maybe 0.5, busy 0. Evening only is 1 when the Evening filter is on, otherwise 0.5.
- Members with no dates count as free and are labelled "hasn't added any dates yet".
- Day score = total / members. 100% glowing mint, 80%+ green, 60 to 79% amber, under 60% grey.
- Every colour also carries a symbol and (when zoomed) the percentage.

## 6. Notifications without Cloud Functions

- The app saves each device's FCM token on the user's private doc.
- When a party is nominated or confirmed the app writes a small `outbox` doc.
- A GitHub Actions cron job runs every 15 minutes, reads the outbox, sends the pushes with the Admin SDK and tidies up. The same workflow runs a daily job (birthdays, 30 day nudges) and a weekly job (F1 and bank holiday refresh).
- The service worker shows the notification itself, so the Firebase SDK is not loaded in the worker.

## 7. Testing

- `npm test`: unit tests for scoring, dates, overlays and .ics.
- `npm run test:rules`: security rules tests in the Firestore emulator.
- Browser smoke test against the Auth and Firestore emulators.
- Final independent review before launch.
