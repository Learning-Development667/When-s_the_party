# Getting The Get Together onto the App Store and Google Play

Mark, this is the plan for the store apps: what is already built, what only you can do, what it costs, and what happens next. No command line is needed for any of it.

## Why go to the stores

A website is not allowed to read a phone's calendar. A store app is, once the person taps **Allow**. So the store apps are what make "import my busy days" work for everyone, on iPhone and Android alike, with nothing for you to set up per person.

- It reads the phone's own calendar, which already includes any Google, iCloud or Outlook calendars the person has added to their phone.
- It only ever asks the phone **when** they are busy. It never asks for titles, places, people or notes, so those never reach the app.
- So there is no "Connect Google Calendar" step, and nothing for Google to verify.

The website keeps working exactly as it does now. Same accounts, same calendars. People can use either.

## What is built so far (v1.11.0)

| Piece | State |
|---|---|
| iPhone and Android app projects wrapped around the existing app | Built |
| Calendar import that reads busy times only | Built, **not yet tried on a real phone** |
| Sign in with Apple and Google using the phone's own sign in sheets | Built, **not yet tried on a real phone** |
| Push notifications through the phone's own system | Built, **not yet tried on a real phone** |
| App icons and launch screens from the brand kit | Built |
| GitHub compiles both apps on every change | Built, and **both compile successfully** (see the **Store apps** workflow) |
| Firebase settings fetched automatically for the apps | Built, **first real run happens after SETUP.md** |
| Signing the apps and sending them to the stores | **Not built yet.** It needs the accounts below first |
| Store listing text and screenshots | **Not written yet.** I will draft them and make the screenshots |

I cannot run the apps on a real iPhone or Android phone from here, so the first real test will be you installing a test build. Expect a round or two of fixes after that.

## What it costs

| Item | Cost | Notes |
|---|---|---|
| Apple Developer Programme | £79 a year | You already have this |
| Google Play developer account | 25 US dollars, once (about £20) | **New cost. Only you can pay it** |
| Firebase, GitHub | Free | Unchanged |

Nothing else is needed. The app itself stays free to run.

## What only you can do

The stores insist that the account holder does these. I have kept the list as short as I can and will automate everything else.

### 1. Finish SETUP.md first

The store apps use the same Firebase project as the website, so the website needs to be live first: https://github.com/Learning-Development667/When-s_the_party/blob/main/SETUP.md

### 2. Open a Google Play developer account

1. Go to https://play.google.com/console/signup
2. Choose the account type. This choice matters:
   - **Organisation** (Mark 1 Apps Ltd): Google asks for a D-U-N-S number for the company (free from Dun and Bradstreet, but it can take a few weeks to arrive). Once approved you can publish straight away.
   - **Personal**: quicker to open, but Google makes new personal accounts run a private test with at least 12 people for 14 days before the app can go public.
3. Pay the 25 dollar fee and finish Google's identity checks.

My recommendation: if Mark 1 Apps Ltd already has a D-U-N-S number, choose Organisation. If not, choose Personal and use your friends as the 12 testers, because they are your first users anyway.

### 3. Create the app in App Store Connect

1. Go to https://appstoreconnect.apple.com/apps
2. Click the blue **+** and choose **New App**.
3. Platforms: tick **iOS**.
4. Name: `The Get Together` (if Apple says the name is taken, try `The Get Together: Party Planner`).
5. Primary language: **English (U.K.)**
6. Bundle ID: choose **The Get Together - uk.co.mark1apps.gettogether** (you made this in SETUP.md Part 5b).
7. SKU: `gettogether`
8. User Access: **Full Access**. Click **Create**.

### 4. Let GitHub send builds to Apple for you

1. Go to https://appstoreconnect.apple.com/access/integrations/api
2. Click **Generate API Key** (or the **+**).
3. Name: `GitHub`. Access: **App Manager**. Click **Generate**.
4. Click **Download** next to the new key. A file ending in `.p8` is saved. You can only download it once.
5. On the same page, copy the **Issuer ID** (at the top) and the **Key ID** (next to your key) into your note.
6. Tell me you have these three things. I will then give you the exact three secrets to add in GitHub, in the same way as SETUP.md Part 8.

### 5. Switch on push notifications for the iPhone app

1. Go to https://developer.apple.com/account/resources/authkeys/list
2. Click the blue **+**. Key Name: `Get Together Push`
3. Tick **Apple Push Notifications service (APNs)**. Click **Continue**, then **Register**.
4. Click **Download** and keep the `.p8` file. Copy the **Key ID**.
5. Go to https://console.firebase.google.com/project/_/settings/cloudmessaging and click your project.
6. Under **Apple app configuration**, find **The Get Together** (it appears after the Store apps workflow has run once with your Firebase secret in place).
7. Under **APNs Authentication Key**, click **Upload**. Choose the `.p8` file, then paste the Key ID and your Team ID. Click **Upload**.

## What happens next, in order

| Step | Who | What |
|---|---|---|
| 1 | You | SETUP.md, so the website is live |
| 2 | You | Parts 2 to 5 above |
| 3 | Me | Build the signing and upload step, so every change goes to TestFlight (Apple's test system) and Google Play's test track by itself |
| 4 | Me | Draft the store listings, the privacy answers both stores ask for, and the screenshots |
| 5 | You | Install the test builds on a real iPhone and a real Android phone and try the checklist below |
| 6 | Me | Fix whatever the phones turn up |
| 7 | You | Press **Submit for review** in each store (they require the account holder to do this) |
| 8 | Me | Switch the website's "Coming soon" to "Get the app" with links to both stores |

## How long it takes

- **Apple review:** usually one to three days per submission.
- **Google review:** up to a week for a brand new app, sometimes longer.
- **Google personal accounts:** add the 14 day private test before going public.

So "as soon as possible" is realistically two to four weeks from the day the accounts are ready, most of it waiting on the stores.

## Things that could go wrong

- **Apple can turn down apps that are "just a website in a wrapper".** This app has real phone features (calendar import, push notifications, Sign in with Apple), which is what they look for, but I can't promise the first review passes.
- **Apple requires Sign in with Apple** when Google sign in is offered. It is already there.
- **Both stores require a way to delete your account inside the app.** It is already there, in Settings.
- **Both stores require a privacy policy on a public web address.** It is at `/privacy` on the website. Your contact email must be in it before you submit (SETUP.md Part 12).

## Test checklist for the first builds

- [ ] The app opens to the animated loading screen, then sign in.
- [ ] Sign in with Apple, with Google, and with email and password.
- [ ] Your calendars and dates are the same as on the website.
- [ ] In a calendar, tap **My dates**, then **Import**, then **Read my calendar**. Your phone asks permission. Tap **Allow**.
- [ ] The app shows how many busy days it found. It shows no event names anywhere.
- [ ] Turn on notifications in Settings. Have a second account nominate a party and check it arrives.
- [ ] Tap an invite link on the phone. It should open the website for now; opening the app directly comes later.
- [ ] Take a photo for a calendar background.
- [ ] "Add to my calendar" on a confirmed party.

## For developers

```
npm run native:config   # Firebase settings for the apps (stand-ins without the secret)
npm run build:native    # build the web app and copy it into android/ and ios/
npm run native:assets   # remake icons and launch screens from the brand kit
```

- The shell is Capacitor 8. `android/` and `ios/` are committed; `cap sync` runs in CI.
- `native/busy-calendar` is a small local plugin. Its Swift and Java sources are the whole of the calendar access: read them to see that only start, end, all-day, availability and status are ever requested.
- `src/native.js` is the only place the web code talks to native code.
- The version still comes from `package.json` only (Android reads it in `android/app/build.gradle`; the iPhone build passes it to Xcode).
