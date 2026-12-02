# Beta test rounds

Each round, six tester personas (from the pool in .claude/workflows/beta-test.js) use the app like real people, and a judge reproduces every finding before it counts. Rounds rotate through the pool, so each one looks at the app differently.

| Round | Date | Testers | Confirmed | Fixed in |
|---|---|---|---|---|
| 0 (user group test) | 30 Nov 2026 | scoring, ranking, end to end, marking, dates, parties | 26 | v1.12.56 to v1.12.58 |
| 1 | 1 Dec 2026 | organiser, reluctant, shifts, parent, access, smallphone | 22 (31 raw, 6 dropped) | v1.12.62 |
| 2 | 1 Dec 2026 | twophones, abroad, importer, admin, parties, privacy, plus shifts and parent again | 28 (35 raw, 7 dropped) | v1.12.65 |
| 3 | 1 Dec 2026 | reviewer, copy, organiser, reluctant, access, smallphone, plus abroad and twophones again | 27 (39 raw, 9 dropped) | v1.12.67 |
| 4 | 1 Dec 2026 | admin, parties, privacy, importer, shifts, parent, plus reluctant and abroad again | 24 (30 raw, 3 dropped) | v1.12.70 |
| 5 | 1 Dec 2026 | organiser, twophones, smallphone, access, copy, reviewer | 28 (30 raw, 2 dropped) | v1.12.70 |

Round 1 headlines: days where people hadn't answered still showed as "Everyone free" in most places; best dates and months favoured months nobody had filled in; a party didn't make you busy elsewhere if you'd marked the day Free; joining as whoever is signed in on a shared phone; several offline moments with no message.

Gaps the round 1 judge listed for later rounds: real store apps (calendar import, Add to my calendar, push, deep links), Apple and Google sign in and password reset, two phones at once, hostile security rule probing, admin tasks, moving and cancelling parties, other time zones, overlays (bank holidays, birthdays, F1), iPad and desktop, many groups and very large groups, and re-running the shifts and parent groups after the scoring fixes.

Round 2 headlines: a faked in-app invite could pull you into a stranger's group; a deleted account's invites stayed on friends' Home pages; other groups' raw data showed which busy days were parties; two phones could undo each other's profile and party edits; friends abroad saw the wrong day for parties; switching marking way garbled rotas; a day where nobody said they were free could turn green; nobody was told when a confirmed party moved or was called off.

Gaps the round 2 judge listed: real store apps and push, Google and Apple sign in, screen readers, groups of 15 to 30, 320 wide and tablet layouts, installing to the home screen and starting offline, overlays and the feedback form, and a brand-new person arriving from a WhatsApp link.

Round 3 headlines: signing out offline threw away dates marked as "Saved offline"; a second phone or iPad could undo a group rename, a marking-way switch or a settings switch; joining from a party link said the party had been called off until a reload; "Half can make it" over 1 of 4 free; friends abroad saw a different best date; Apple sign in dropped the name Apple gives, and deleting an account didn't tell Apple; the privacy policy and iPhone calendar permission text were out of date; the Android camera never opened.

Gaps the round 3 judge listed: real phones and store builds (native sign in, camera, calendar import, links from WhatsApp), real push and the scheduled job with realistic data, group handover edge cases, 30+ members and months of parties (Spark quotas, load speed), real VoiceOver and TalkBack, five or more groups per person, names in other scripts and emoji, password reset and email change, offline edits racing deletes, and a re-run of party-link joining and the abroad best date.

Round 4 headlines: a shift rota on all seven days was refused by the server (too many checks for Firestore's limit) while the phone said Saved; invite names could be faked by a tampered app; a tampered app could move a party and keep everyone Going; going to one party made you look free all month in other groups; all-day holidays could be missed by the phone calendar import; deleting a past party told everyone it was called off.

Round 5 headlines: deleting your account on one device let the other quietly create a new profile for the deleted account; a vote sent late after a move or after voting closed was never checked; replying to a party counted as adding dates; the store apps showed "Something went wrong" on the sign in page at start; no way to report or hide a person (an Apple rule for apps where people share content); the invite sheet's buttons ran off the screen.

Gaps the round 4 and 5 judges listed: real phones and store builds, every big write near Firestore's limit, 15 to 30 people and 8+ groups, password reset and email change, real VoiceOver and TalkBack, overlays with the best date, other scripts and emoji, the scheduled jobs end to end on the emulator, photos on a slow connection, and the abroad persona after the UK-date changes.

Finished: Mark decided on 2 Dec 2026 that five rounds are enough for an app this size. No round 6. The workflow stays in .claude/workflows/beta-test.js if he ever wants another.
