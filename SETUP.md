# Setting up The Get Together

Mark, this is everything you need to do yourself to put the app live. It is written so you never need a command line: everything is clicking and pasting in a web browser.

- **Time:** about an hour, start to finish.
- **Cost:** nothing. Everything here is on free plans. If any screen offers to "Upgrade" or asks for a card, say no.
- **Do the parts in order.** Each part builds on the one before.

You will collect a few bits of text as you go. Open a blank note (Notes or Notepad) and paste them in as you collect them:

| What | Where you get it | Looks like |
|---|---|---|
| **Project ID** | Part 1 | `the-get-together-ab12c` |
| **Your app's web address** | Part 1 | `https://the-get-together-ab12c.web.app` |
| **Apple Team ID** | Part 5 | `A1B2C3D4E5` |
| **Apple Services ID** | Part 5 | `uk.co.mark1apps.gettogether.web` |
| **Apple Key ID** | Part 5 | `ABC123DEFG` |
| **Web Push key** | Part 6 | a long line of letters and numbers starting with `B` |

Wherever you see `PROJECT-ID` below, swap in your own Project ID.

---

## Part 1: Create the Firebase project

1. Go to https://console.firebase.google.com/
2. Sign in with the Google account you want to own the app.
3. Click **Create a Firebase project** (it may say **Add project**).
4. Type the name: `The Get Together`
5. Under the name box you will see the **Project ID** in small grey text (for example `the-get-together-ab12c`). **Copy it into your note.** Then write down your web address: it is `https://` + your Project ID + `.web.app`
6. Click **Continue**.
7. If it offers AI assistance (Gemini), you can leave it switched off. Click **Continue**.
8. Switch **Google Analytics** to **off** (the app doesn't use it). Click **Create project**.
9. Wait for it to finish, then click **Continue**.

Check the plan: at the bottom left of the Firebase screen it should say **Spark** and **No-cost**. Leave it like that for ever.

## Part 2: Register the web app

1. On the project's home page, click the **web** button. It is a circle with `</>` in it. (If you can't see it, click **Add app** first.)
2. App nickname: `The Get Together`
3. **Tick the box** "Also set up Firebase Hosting for this app". This matters: it is how the app finds its settings.
4. Click **Register app**.
5. It now shows some code and commands. **Ignore all of it.** Keep clicking **Next** until you can click **Continue to console**.

## Part 3: Create the database

1. Go to https://console.firebase.google.com/project/_/firestore and click your project.
2. Click **Create database**.
3. If it asks for an edition, choose **Standard**.
4. Location: choose **europe-west2 (London)**. (This can't be changed later.)
5. Choose **Start in production mode**.
6. Click **Create** (or **Enable**).

You don't need to touch the rules. The app's security rules are installed automatically in Part 9.

## Part 4: Switch on sign in (email and Google)

1. Go to https://console.firebase.google.com/project/_/authentication and click your project.
2. Click **Get started**.

**Email and password**

3. Click **Email/Password**.
4. Switch the first toggle (**Email/Password**) to **on**. Leave "Email link (passwordless sign-in)" **off**.
5. Click **Save**.

**Google**

6. Click **Add new provider**, then **Google**.
7. Switch **Enable** to **on**.
8. "Public-facing name for project": type `The Get Together`
9. "Support email for project": choose your email address.
10. Click **Save**.

**One person, one account**

11. Click the **Settings** tab (next to "Sign-in method").
12. Click **User account linking**.
13. Make sure **Link accounts that use the same email** is selected. Click **Save** if you changed it.

**Check your web address is trusted**

14. Still on the **Settings** tab, click **Authorised domains**.
15. Check that `PROJECT-ID.web.app` is in the list. (It normally is. If not, click **Add domain**, type it and click **Add**.)

**Tell Google about your web address**

This step makes Google sign in work properly on iPhone.

16. Go to https://console.cloud.google.com/apis/credentials
17. At the top of the page, click the project name and choose **The Get Together**.
18. Under "OAuth 2.0 Client IDs", click **Web client (auto created by Google Service)**.
19. Under **Authorised JavaScript origins**, click **Add URI** and paste: `https://PROJECT-ID.web.app`
20. Under **Authorised redirect URIs**, click **Add URI** and paste: `https://PROJECT-ID.web.app/__/auth/handler`
    (That is two underscores before `auth`. Leave the address that is already there.)
21. Click **Save**.

## Part 5: Sign in with Apple

You need your Apple Developer account for this. It has four small jobs: an App ID, a Services ID, a key, then pasting them into Firebase.

**5a. Find your Team ID**

1. Go to https://developer.apple.com/account
2. Scroll down to **Membership details**. Copy the **Team ID** into your note.

**5b. Create an App ID**

1. Go to https://developer.apple.com/account/resources/identifiers/list
2. Click the blue **+** button next to "Identifiers".
3. Choose **App IDs**. Click **Continue**.
4. Choose **App**. Click **Continue**.
5. Description: `The Get Together`
6. Bundle ID: choose **Explicit** and type: `uk.co.mark1apps.gettogether`
7. Scroll down the list of capabilities and tick **Sign In with Apple**.
8. Click **Continue**, then **Register**.

**5c. Create a Services ID**

1. You should be back on the Identifiers list. Click the blue **+** again.
2. Choose **Services IDs**. Click **Continue**.
3. Description: `The Get Together` (people see this name when they sign in).
4. Identifier: `uk.co.mark1apps.gettogether.web` **Copy this into your note** as your Apple Services ID.
5. Click **Continue**, then **Register**.
6. Now click the Services ID you just made in the list. (If you can't see it, use the dropdown at the top right of the list and choose **Services IDs**.)
7. Tick **Sign In with Apple**, then click **Configure** next to it.
8. Primary App ID: choose **The Get Together**.
9. **Domains and Subdomains**: paste these two, separated by a comma:
   `PROJECT-ID.web.app, PROJECT-ID.firebaseapp.com`
10. **Return URLs**: paste these two, separated by a comma:
    `https://PROJECT-ID.web.app/__/auth/handler, https://PROJECT-ID.firebaseapp.com/__/auth/handler`
11. Click **Next**, then **Done**.
12. Click **Continue**, then **Save**.

**Domain verification.** Apple usually accepts the domains straight away now. If Apple shows a **Verify** or **Download** button next to a domain, do this:

1. Click **Download**. You get a file called `apple-developer-domain-association.txt`.
2. Go to https://github.com/Learning-Development667/When-s_the_party/new/main/public
3. In the "Name your file" box type exactly: `.well-known/apple-developer-domain-association.txt`
4. Open the downloaded file in TextEdit or Notepad, copy everything, and paste it into the big box on GitHub.
5. Click **Commit changes**, then **Commit changes** again.
6. Finish Parts 6 to 9 so the app is live, then come back to Apple and click **Verify**.

**5d. Create a key**

1. Go to https://developer.apple.com/account/resources/authkeys/list
2. Click the blue **+** button.
3. Key Name: `Get Together Sign In`
4. Tick **Sign in with Apple**, then click **Configure** next to it.
5. Primary App ID: choose **The Get Together**. Click **Save**.
6. Click **Continue**, then **Register**.
7. Click **Download**. A file ending in `.p8` is saved. **You can only download it once**, so keep it somewhere safe.
8. Copy the **Key ID** shown on the page into your note.

**5e. Give them to Firebase**

1. Go to https://console.firebase.google.com/project/_/authentication/providers and click your project.
2. Click **Add new provider**, then **Apple**.
3. Switch **Enable** to **on**.
4. Services ID: paste your Apple Services ID (`uk.co.mark1apps.gettogether.web`).
5. Click **OAuth code flow configuration** to open it.
6. Apple team ID: paste your Team ID.
7. Key ID: paste your Key ID.
8. Private key: open the `.p8` file in TextEdit (Mac) or Notepad (Windows). Copy **everything**, including the lines that say `BEGIN PRIVATE KEY` and `END PRIVATE KEY`, and paste it in.
9. Click **Save**.

## Part 6: Get the notifications key (FCM)

1. Go to https://console.firebase.google.com/project/_/settings/cloudmessaging and click your project.
2. Check that **Firebase Cloud Messaging API (V1)** says **Enabled**. (It normally does.)
3. Scroll down to **Web configuration**, then **Web Push certificates**.
4. Click **Generate key pair**.
5. A long line of letters and numbers appears under "Key pair". Copy it into your note as your **Web Push key**.

## Part 7: Create the key GitHub uses to publish the app

This is a private key file. Treat it like a password: never email it, never put it in the repo.

**7a. Download the key**

1. Go to https://console.firebase.google.com/project/_/settings/serviceaccounts/adminsdk and click your project.
2. Click **Generate new private key**.
3. Click **Generate key**. A file ending in `.json` is saved to your Downloads folder.

**7b. Let that key publish the app**

1. Go to https://console.cloud.google.com/iam-admin/iam
2. At the top of the page, check the project is **The Get Together**.
3. In the list, find the row whose name starts with `firebase-adminsdk`.
4. Click the **pencil** icon at the right-hand end of that row.
5. Click **Add another role**.
6. In the "Select a role" box, type `Firebase Admin` and click **Firebase Admin** in the results.
7. Click **Save**.

## Part 8: Add two secrets to GitHub

1. Go to https://github.com/Learning-Development667/When-s_the_party/settings/secrets/actions
2. Click **New repository secret**.
3. Name: type exactly `FIREBASE_SERVICE_ACCOUNT`
4. Secret: open the `.json` file from Part 7 in TextEdit or Notepad. Select all, copy, and paste it in. It starts with `{` and ends with `}`.
5. Click **Add secret**.
6. Click **New repository secret** again.
7. Name: type exactly `FCM_VAPID_KEY`
8. Secret: paste your **Web Push key** from Part 6.
9. Click **Add secret**.
10. Now delete the `.json` file from your Downloads folder and empty the bin. (If you ever need another, repeat Part 7a and replace the secret.)

## Part 9: Publish the app

1. Go to https://github.com/Learning-Development667/When-s_the_party/actions
2. If you see a green button saying **I understand my workflows, go ahead and enable them**, click it.
3. In the list on the left, click **Deploy**.
4. Click **Run workflow** (on the right), then the green **Run workflow** button.
5. Wait about 3 minutes. Refresh the page. A green tick means it worked.
6. Open your web address: `https://PROJECT-ID.web.app`

You should see the animated loading screen, then the sign in page. From now on, the app republishes itself every time the code on `main` changes.

## Part 10: Start the reminders

1. Go to https://github.com/Learning-Development667/When-s_the_party/actions/workflows/scheduled.yml
2. Click **Run workflow**, leave "Which job to run" on **all**, then click the green **Run workflow** button.
3. Wait a minute and refresh. A green tick means the F1 dates and bank holidays have been loaded.

After this it runs by itself: every 15 minutes for party notifications, once a day for birthdays and nudges, once a week for F1 and bank holidays.

## Part 11: Try it out

Work down this list. Tick each one off.

- [ ] Open `https://PROJECT-ID.web.app` on your phone.
- [ ] Create an account with **email and password**. Add your name and birthday.
- [ ] Sign out (Settings, then Sign out). Sign back in with **Google** using the same email address. You should land in the same account. (If you hadn't clicked the link in the "verify your email" message yet, Google takes over as the way in and the password is removed. That is Firebase protecting the account, and it is fine.)
- [ ] In Settings, under "Sign in", tap **Link Apple** and finish the Apple steps.
- [ ] On iPhone: in Safari tap **Share**, then **Add to Home Screen**. Open the app from your home screen and sign in.
- [ ] In Settings, switch on **Notifications on this device** and tap **Allow**.
- [ ] You already have a calendar of your own, called "Mark's Get Together" (everyone gets one). Open it, tap the **cog** at the top right, change the name to `When's the Party` and tap **Save**.
- [ ] Tap the QR button at the top right, tap **Copy link** (or **Share**) and send the invite link to your group, for example in WhatsApp. Each person taps it, signs up, and lands in When's the Party with their own blank Get Together alongside it. To test on your own, use a second device signed in with a **different account** (a different email address). Join with it and switch on notifications there too.
- [ ] Tap **My dates** and mark a few busy days.
- [ ] Go to **Parties**, nominate a party, then confirm it. Enjoy the confetti.
- [ ] On the second device, check a notification arrives within about 15 minutes. (You never get a notification for something you did yourself, which is why the second device needs its own account.)

## Part 12: Three things to finish later

**Add the "When's the Party" background picture**

1. Make sure the picture is called exactly `whens-the-party.webp`
2. Go to https://github.com/Learning-Development667/When-s_the_party/upload/main/brand/backgrounds
3. Drag the picture onto the page.
4. Click **Commit changes**.
5. Wait about 3 minutes. The calendar called "When's the Party" picks it up by itself. Any other picture you add to that folder appears as a choice in a calendar's settings.

**Add the Mark 1 Apps logo to the loading screen**

The loading screen says "by Mark 1 Apps" in words until the logo file is added. The loading screen is dark, so use the version of the logo made for dark backgrounds, with a transparent background.

1. Name the file exactly `mark1apps-on-dark.svg` (best) or `mark1apps-on-dark.png` (make it at least 400 pixels wide).
2. Go to https://github.com/Learning-Development667/When-s_the_party/upload/main/brand/logo
3. Drag the file onto the page.
4. Click **Commit changes**.
5. Wait about 3 minutes. The logo now appears on the loading screen, under the word "by".

**Add your contact email to the privacy policy**

1. Go to https://github.com/Learning-Development667/When-s_the_party/edit/main/src/screens/Privacy.jsx
2. Near the top, find `[CONTACT EMAIL TO BE ADDED]`
3. Replace it with your contact email, keeping the quote marks around it. For example: `'hello@mark1apps.co.uk'`
4. Click **Commit changes**, then **Commit changes** again.

**Optional: your own web address.** If you later want an address like `gettogether.mark1apps.co.uk`, add it in https://console.firebase.google.com/project/_/hosting/sites (click **Add custom domain**). You must then also add the new address to the Google list (Part 4, steps 19 and 20) and the Apple lists (Part 5c, steps 9 and 10), and to **Authorised domains** (Part 4, step 15).

---

## If something goes wrong

| What you see | What to do |
|---|---|
| The app says "Nearly there" | Part 2 step 3 was missed. Go to https://console.firebase.google.com/project/_/settings/general, scroll to "Your apps", and check there is a web app. If there is, click **Link to a Firebase Hosting site** and choose your site. Then run Part 9 again. |
| Deploy has a red cross and mentions "permission" or "403" | Redo Part 7b. If it still fails, repeat 7b and also add the role **Service Usage Consumer**. Then run Part 9 again. |
| Deploy has a red cross and mentions "JSON" | The `FIREBASE_SERVICE_ACCOUNT` secret isn't the whole file. Redo Part 8 steps 2 to 5, copying everything from `{` to `}`. |
| Google sign in says "redirect_uri_mismatch" | Part 4 step 20 has a typo. It must be exactly `https://PROJECT-ID.web.app/__/auth/handler` |
| Apple sign in says "invalid_request" or "invalid redirect" | Check the Return URLs in Part 5c step 10 and the Services ID in Part 5e step 4. |
| Sign in says "This web address isn't approved" | Do Part 4 steps 14 and 15. |
| "Notifications haven't been set up for this app yet" in Settings | The `FCM_VAPID_KEY` secret is missing or was added after the last deploy. Check Part 8 steps 6 to 9, then run Part 9 again. |
| Notifications don't arrive on iPhone | The app must be opened from the home screen icon, not from Safari. iPhone needs iOS 16.4 or newer. |
| Notifications arrive late | They are sent in batches every 15 minutes, and GitHub can run a few minutes behind at busy times. |
| No notification when I nominate or confirm a party myself | That's deliberate: you are never notified about your own actions. Test with a second account. |
| "Add to my calendar" does nothing on iPhone | Tap **Use Google Calendar instead** underneath it, and please tell me so it can be improved. |
| No F1 or bank holiday markers | Run Part 10 again. |

## Staying free

- **Firebase Spark plan:** 50,000 reads and 20,000 writes a day, 1 GB of data, 10 GB of hosting. That is plenty for hundreds of people. If a limit is ever reached the app pauses until the next day: it never charges you.
- **GitHub Actions:** free and unlimited for a public repository like this one. **Keep the repository public.** If it were made private, the reminders job would use more than the free monthly minutes.
- **Never click "Upgrade" in Firebase.** The app deliberately avoids everything that needs the paid plan (no Cloud Functions, no Storage).
- You can keep an eye on usage at https://console.firebase.google.com/project/_/usage
