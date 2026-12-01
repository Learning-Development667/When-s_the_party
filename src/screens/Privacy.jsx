import { useEffect } from 'preact/hooks';
import { TopBar } from '../ui/kit.jsx';
import { nativePlatform } from '../native.js';
import { appleDeleteNote, inTheApps } from '../lib/storeWords.js';

// The contact address shown in the privacy policy.
export const CONTACT_EMAIL = 'support@mark1apps.co.uk';

export function Privacy() {
  // Links such as /privacy#delete-account (the Google Play deletion link) open at that section.
  useEffect(() => {
    const id = location.hash.slice(1);
    const el = id && /^[a-z-]+$/.test(id) ? document.getElementById(id) : null;
    if (el) el.scrollIntoView();
  }, []);
  return (
    <div class="screen">
      <TopBar title="Privacy policy" backTo="/" />
      <main id="main" class="page prose">
        <p class="muted small">The Get Together is made by Mark 1 Apps Ltd. Last updated: December 2026.</p>

        <h2>The short version</h2>
        <p>We only collect what the app needs to help you and your friends find a date. We don't sell your data, show adverts or track you around the web.</p>

        <h2>What we store</h2>
        <ul>
          <li><strong>Your account:</strong> your email address and how you sign in (Apple, Google or email and password). This is handled by Google Firebase Authentication.</li>
          <li><strong>Your profile:</strong> your display name, an optional photo and an optional birthday (day and month only, never the year). If you sign in with Apple, Apple may give us your name the first time, and we use it to fill in your display name, which you can change.</li>
          <li><strong>Your dates:</strong> the days you've marked as Busy, Maybe, AM free, PM free or Free, any repeating pattern, and, if you say so, the month you're free on the other days up to. We never ask for, store or show a reason.</li>
          <li><strong>Days at a party:</strong> if you say you're going to a confirmed party, that day shows as Busy in your other groups (Maybe if you might go). The copy of your dates they can see saves it as an ordinary Busy or Maybe, so they can't tell it's a party, let alone which party or which group. Only your own private copy remembers it came from a party, so it can come off again if the party moves or is called off.</li>
          <li><strong>Groups and parties:</strong> group names and backgrounds, party details and your votes.</li>
          <li><strong>Notifications:</strong> if you turn them on, a device token so we can send them, and your notification choices.</li>
          <li><strong>Settings:</strong> things like dark mode and which calendar layers you show.</li>
          <li><strong>Email addresses you invite:</strong> if you invite a friend by typing their email address, we keep it with the invite so it reaches them when they sign in, and so their phone can tell them if they already use the app. Only you and they can see it, and we never email them. It's deleted when they accept or decline, when either of you deletes the invite, when you delete your account, or after 30 days at most.</li>
          <li><strong>Feedback you send:</strong> your message, the topic and face you chose, your display name, the app version, the page you were on, your device and browser type and your screen size. Your email address is only included if you tick that we can reply. Only Mark 1 Apps Ltd can read it. It's kept for up to 12 months to help fix problems, including after you delete your account; email us if you'd like it removed sooner.</li>
          <li><strong>Reports you make:</strong> if you report a person or a party, the report is sent like feedback (above), and also says which group and which person or party it's about. The person you report isn't told who reported them.</li>
          <li><strong>People you've hidden:</strong> if you hide someone, a list of who you've hidden is kept privately on your account, so it works on all your devices. Only you can see it. It's deleted with your account.</li>
        </ul>

        <h2>Photos and the camera</h2>
        <p>You can add a profile photo or a group background from your photos, or take one with the camera. The camera is only used while its screen is open, and only the picture you choose is saved, made smaller on your device first. Nothing else from your photos or camera is read or uploaded.</p>

        <h2>Importing from your own calendar</h2>
        <p>{inTheApps(nativePlatform)} you can choose to import busy days from your phone's calendar (on the website this is coming soon). It only happens if you ask for it and allow it on your phone. The app reads your events' times, titles and which calendar they're in, only so it can show you, on your own phone, what each day is before you import it and when you tap What's on. It also checks whether you turned an invitation down, so invitations you've declined don't count as busy. Only a mark for each day is saved (Busy, Maybe, AM free, PM free or Free), the same marks you can choose yourself. Event titles, places, people, notes and links are never saved, uploaded or shown to anyone else. You choose which calendars count, and you can change or clear the imported days at any time. The app also keeps a private note of which days came from an import, and which ones you left out or set back to Free (dates only, never what the events were), which only you can see, so importing again can clear days whose plans have moved and doesn't offer days you've said no to. It's deleted with your account. Which calendars you chose to count is remembered on your phone only.</p>
        <p>"Add to my calendar" on a confirmed party opens your phone's own New Event screen with the party filled in. Nothing is added unless you tap Add there, and the app doesn't read your calendar to do it.</p>

        <h2>Who can see it</h2>
        <ul>
          <li>Only members of a group can see anything in that group. That includes your name, photo, birthday (day and month) and whether you're free on a date.</li>
          <li>People who aren't in a group with you can't see anything about you. The one exception is an invite link: anyone you send it to can see the group's name and the first name of the person who started it, so they know what they're joining.</li>
          <li>Your email address is never shown to other members.</li>
        </ul>

        <h2>Where it's kept</h2>
        <p>Your data is stored with Google Firebase (Authentication, Cloud Firestore, Hosting and Cloud Messaging), which acts as our data processor. Scheduled reminders are sent by an automated job run on GitHub. Race dates come from the Jolpica F1 service and bank holidays from GOV.UK; we don't send them any of your information.</p>

        <h2>Cookies and storage on your device</h2>
        <p>We don't use advertising or analytics cookies. The app keeps you signed in and saves a copy of your groups and dates on your device so it works offline.</p>

        <h2>Your choices</h2>
        <ul>
          <li>You can change your profile, dates and notification choices at any time in the app.</li>
          <li>You can leave a group at any time.</li>
          <li>You can hide someone: open the group, tap <strong>People</strong>, tap their name, then <strong>Hide</strong>. You stop seeing their photo, the title and details of parties they suggest are folded away, and they can't invite you to groups any more. They aren't told. You can show them again the same way.</li>
          <li>You can report a person (the same way, then <strong>Report</strong>) or a party (on the party's page, <strong>Report this party</strong>).</li>
          <li>You can delete your account in Settings (see below).</li>
          <li>You have rights under UK data protection law, including to see, correct or erase your data, and to complain to the Information Commissioner's Office (ico.org.uk).</li>
        </ul>

        <h2 id="delete-account">Deleting your account</h2>
        <p>You can delete your account and your data yourself, at any time, in the app or on the website:</p>
        <ol>
          <li>Open The Get Together and sign in.</li>
          <li>Tap your picture at the top of the home page to open Settings.</li>
          <li>Scroll down and tap <strong>Delete my account</strong>.</li>
          <li>Confirm it's you, then tap <strong>Delete my account for good</strong>.</li>
        </ol>
        <p>This deletes your account, profile, photo, birthday, dates, votes, device tokens, the invites you sent or received, your list of people you've hidden and your place in every group, straight away. Groups with nobody else in are deleted too. Parties you suggested stay with the group, with your name taken off. If you sign in with Apple, we also tell Apple to forget The Get Together, so it no longer shows under your Apple ID.{appleDeleteNote(nativePlatform)} Feedback you sent is kept for up to 12 months, as above.</p>
        <p>If you can't sign in any more, email <strong>{CONTACT_EMAIL}</strong> from the address on your account and we'll delete it for you within 30 days.</p>

        <h2>Children</h2>
        <p>The Get Together isn't intended for children under 13.</p>

        <h2 id="child-safety">Child safety standards</h2>
        <p>Mark 1 Apps Ltd has zero tolerance for child sexual abuse and exploitation (CSAE), including child sexual abuse material (CSAM). Anyone who uses The Get Together to share, request or promote such material, or to groom or exploit a child, will have their account removed.</p>
        <ul>
          <li>Groups are private and invite only: people can only see the names, photos and dates of members of groups they have been invited to.</li>
          <li>You can report a person or a party right where you see them: in a group's <strong>People</strong>, tap their name, then <strong>Report</strong>; on a party's page, tap <strong>Report this party</strong>. You can also report a safety concern at any time: on the home page or in Settings, choose <strong>Give feedback</strong>, then <strong>Report a safety concern</strong>, or email <strong>{CONTACT_EMAIL}</strong>.</li>
          <li>You can hide anyone in your groups (People, tap their name, then <strong>Hide</strong>): you stop seeing their photo and what their parties say, and they can't invite you any more.</li>
          <li>We review every safety report promptly, remove offending content and accounts, and report child sexual abuse material to the relevant authorities, including the National Crime Agency and the Internet Watch Foundation in the UK, as required by law.</li>
          <li>Our contact for child safety is Mark Brown, Mark 1 Apps Ltd, at <strong>{CONTACT_EMAIL}</strong>.</li>
        </ul>

        <h2>Contact</h2>
        <p>Mark 1 Apps Ltd. Email: <strong>{CONTACT_EMAIL}</strong></p>
        <p class="small muted">If we change this policy we'll update this page and the date at the top.</p>
      </main>
    </div>
  );
}
