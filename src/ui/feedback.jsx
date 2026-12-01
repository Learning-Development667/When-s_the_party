// "Give feedback": testers say how it's going, what it's about, and anything else.
// Saved privately in Firestore (feedback collection). Only Mark reads it, in the
// Firebase console; nobody can read it through the app, not even the sender.
import { useState } from 'preact/hooks';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile } from '../store/session.js';
import { settle } from '../store/profile.js';
import { VERSION } from '../version.js';
import { Icon } from './icons.jsx';
import { Sheet, toast, useAction } from './kit.jsx';
import { haptic } from '../lib/util.js';
import { reportFields } from '../lib/report.js';

const MOODS = [[1, 'Not good'], [2, 'Meh'], [3, 'OK'], [4, 'Good'], [5, 'Love it']];
const FACES = ['😣', '😕', '🙂', '😀', '🤩'];
const TOPICS = [['bug', 'Something\'s broken'], ['hard', 'Hard to use'], ['looks', 'Looks and feel'], ['idea', 'An idea'], ['other', 'Something else'], ['safety', 'Report a safety concern']];

/**
 * about: when reporting a person or a party (beta round 5), { calId, uid, name } or
 * { calId, partyId, uid } (uid: who suggested it). The sheet is then a safety report, and says
 * which group and which person or party it's about, by their ids only.
 */
export function FeedbackSheet({ onClose, about = null }) {
  const [mood, setMood] = useState(0);
  const [topic, setTopic] = useState(about ? 'safety' : '');
  const [text, setText] = useState('');
  const [contact, setContact] = useState(false);
  const [busy, run] = useAction();
  // Only the message is needed; the face and the topic are optional.
  const ok = text.trim().length > 0;

  const send = (close) => run(async () => {
    const u = user.value;
    // Offline, the feedback waits on the phone and sends itself later, so don't sit on "Sending...".
    const sent = await settle(addDoc(collection(db, 'feedback'), {
      uid: u.uid,
      name: ((profile.value && profile.value.displayName) || '').slice(0, 40),
      email: contact && u.email ? u.email.slice(0, 200) : null,
      mood: mood || 3, topic: topic || 'other', text: text.trim().slice(0, 3000),
      // A report also names the group and the person or party, by id (beta round 5).
      ...reportFields(about, u.uid),
      page: location.pathname.slice(0, 200),
      version: VERSION,
      device: navigator.userAgent.slice(0, 300),
      screen: `${window.innerWidth}x${window.innerHeight}`,
      at: serverTimestamp(),
    }));
    haptic([10, 30, 10]);
    if (about) toast(sent === 'queued' ? 'Thank you. Your report will send as soon as you\'re back online.' : 'Thank you. Your report has been sent.', { duration: 5000 });
    else toast(sent === 'queued' ? 'Thank you! It will send as soon as you\'re back online.' : 'Thank you! Your feedback has been sent.');
    close();
  }, () => toast('That didn\'t send. Please check your connection and try again.', { bad: true }));

  if (about) {
    const who = about.partyId ? 'this party' : about.name || 'this person';
    return (
      <Sheet title={about.partyId ? 'Report this party' : `Report ${who}`} onClose={onClose} dirty={() => text.trim().length > 0}
        footer={(close) => <button class="btn primary block" disabled={!ok || busy} onClick={() => send(close)}>{busy ? 'Sending...' : 'Send report'}</button>}>
        <div class="stack lg">
          <p>Tell us what's wrong{about.partyId ? ' with this party' : ''}, for example something offensive, abusive or unsafe. Your report goes privately to Mark 1 Apps, who make The Get Together. {about.partyId ? 'Nobody in the group is' : `${who} isn't`} told who sent it.</p>
          <p class="small muted">We read every report and act on it as quickly as we can, which can mean removing the content or the account. If someone is in danger, call 999.</p>
          <label class="field">
            <span class="label">What happened?</span>
            <textarea class="input" rows={5} maxLength={3000} value={text} onInput={(e) => setText(e.currentTarget.value)}
              placeholder={about.partyId ? 'For example, an offensive title or details' : 'For example, an offensive name, photo or party'} />
          </label>
          <label class="row" style={{ gap: '10px', alignItems: 'flex-start' }}>
            <input type="checkbox" checked={contact} onChange={(e) => setContact(e.currentTarget.checked)} style={{ marginTop: '4px', width: '20px', height: '20px' }} />
            <span class="small">It's fine to email me about this{user.value && user.value.email ? ` (${user.value.email})` : ''}.</span>
          </label>
          <p class="small muted">We also send which group and which {about.partyId ? 'party' : 'person'} this is about, the app version ({VERSION}), your device type and screen size. Nothing else.</p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Give feedback" onClose={onClose} dirty={() => text.trim().length > 0}
      footer={(close) => <button class="btn primary block" disabled={!ok || busy} onClick={() => send(close)}>{busy ? 'Sending...' : 'Send feedback'}</button>}>
      <div class="stack lg">
        <p class="muted">You're helping make The Get Together better. Be honest: what's good, what's confusing, what's broken.</p>
        <div class="field">
          <span class="label" id="fb-mood">How's it going so far? <span class="muted" style={{ fontWeight: 400 }}>(optional)</span></span>
          <div class="moods" role="radiogroup" aria-labelledby="fb-mood" onKeyDown={(e) => {
            const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
            if (!d) return;
            e.preventDefault();
            const next = Math.min(5, Math.max(1, (mood || 3) + (mood ? d : 0)));
            setMood(next);
            requestAnimationFrame(() => { const el = document.querySelector(`.moods [data-mood="${next}"]`); if (el) el.focus(); });
          }}>
            {MOODS.map(([v, l], i) => (
              <button key={v} type="button" role="radio" data-mood={v} aria-checked={mood === v} tabIndex={(mood || 3) === v ? 0 : -1} aria-label={l} class="mood" onClick={() => { haptic(6); setMood(v); }}>
                <span aria-hidden="true">{FACES[i]}</span><small>{l}</small>
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="label" id="fb-topic">What's it about? <span class="muted" style={{ fontWeight: 400 }}>(optional)</span></span>
          <div class="chips" role="group" aria-labelledby="fb-topic">
            {TOPICS.map(([v, l]) => <button key={v} type="button" class="chip" aria-pressed={topic === v} onClick={() => { haptic(6); setTopic(v); }}>{l}</button>)}
          </div>
        </div>
        <label class="field">
          <span class="label">Tell us more</span>
          <textarea class="input" rows={5} maxLength={3000} value={text} onInput={(e) => setText(e.currentTarget.value)}
            placeholder="What were you trying to do, and what happened?" />
        </label>
        <label class="row" style={{ gap: '10px', alignItems: 'flex-start' }}>
          <input type="checkbox" checked={contact} onChange={(e) => setContact(e.currentTarget.checked)} style={{ marginTop: '4px', width: '20px', height: '20px' }} />
          <span class="small">It's fine to email me about this{user.value && user.value.email ? ` (${user.value.email})` : ''}.</span>
        </label>
        <p class="small muted">We also send the app version ({VERSION}), your device type and screen size, to help track down problems. Nothing else.</p>
      </div>
    </Sheet>
  );
}

/** The big button at the bottom of the home page. */
export function FeedbackButton({ onClick }) {
  return (
    <button type="button" class="feedback-big" onClick={onClick}>
      <span class="fb-icon" aria-hidden="true"><Icon name="sparkles" size={22} /></span>
      <span class="fb-text"><strong>Give feedback</strong><span>Tell us what works and what doesn't</span></span>
      <Icon name="chevR" size={18} />
    </button>
  );
}
