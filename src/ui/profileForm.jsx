// Name, optional photo and birthday (day and month only). Used at first sign in and in Settings.
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Avatar, toast, useAction } from './kit.jsx';
import { MONTHS, daysInMonth } from '../lib/dates.js';
import { makeProfilePhoto, pickImage } from '../lib/images.js';
import { CameraSheet, canUseCamera } from './camera.jsx';
import { profileFormDirty } from '../lib/forms.js';
import { followProfile, profileChanges } from '../lib/twoDevices.js';
import { saveProfile } from '../store/profile.js';
import { user, profile, myPhoto, nameFromSignIn } from '../store/session.js';

/** dirtyRef (optional): kept up to date with whether there are unsaved changes, for the sheet's "Discard this?" check. */
export function ProfileForm({ submitLabel = 'Save', onSaved, dirtyRef }) {
  const p = profile.value;
  const u = user.value;
  // Apple gives the name only on the first sign in, so it fills the box here (Apple's review rule).
  const [name, setName] = useState((p && p.displayName) || (u && u.displayName) || nameFromSignIn.value || '');
  const [day, setDay] = useState(p && p.birthday ? String(p.birthday.d) : '');
  const [month, setMonth] = useState(p && p.birthday ? String(p.birthday.m) : '');
  const [photo, setPhoto] = useState(undefined); // undefined = unchanged
  const [busy, run] = useAction();
  const [nameError, setNameError] = useState('');
  const shownPhoto = photo === undefined ? myPhoto.value : photo;
  const [start, setStart] = useState(() => ({ name, day, month }));
  // Changed on my other device while this is open: the boxes I haven't touched follow it,
  // and saving only sends what I've changed here (beta round 2).
  const liveName = (p && p.displayName) || (u && u.displayName) || '';
  const liveDay = p && p.birthday ? String(p.birthday.d) : '';
  const liveMonth = p && p.birthday ? String(p.birthday.m) : '';
  useEffect(() => {
    if (!p) return;
    const next = followProfile({ name, day, month }, start, { name: liveName, day: liveDay, month: liveMonth });
    if (!next) return;
    setName(next.form.name); setDay(next.form.day); setMonth(next.form.month); setStart(next.start);
  }, [liveName, liveDay, liveMonth]);
  if (dirtyRef) dirtyRef.current = profileFormDirty({ name, day, month, photo }, start);
  // 2024 is a leap year, so 29 February is offered.
  const maxDay = month ? daysInMonth(2024, Number(month)) : 31;

  // camera: false, or { file } (a library photo to frame), or {} (the app's own camera).
  const [camera, setCamera] = useState(false);
  const use = async (source) => {
    try { setPhoto(await makeProfilePhoto(source)); }
    catch { toast('That photo couldn\'t be opened. Try a different one.', { bad: true }); }
  };
  // The app's own camera where the phone allows it; otherwise the phone's photo picker.
  // Either way the photo is framed (moved and zoomed) before it's used.
  const choose = async () => {
    if (canUseCamera()) { setCamera({}); return; }
    const file = await pickImage();
    if (file) setCamera({ file });
  };
  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError('Please add your name.');
      const el = document.getElementById('pf-name');
      if (el) el.focus();
      return;
    }
    setNameError('');
    run(async () => {
      // A first profile (no name yet) sends everything; after that only what changed since this opened.
      const changes = p && p.displayName ? profileChanges({ name, day, month }, start, photo) : { displayName: name, birthday: day && month ? { d: Number(day), m: Number(month) } : null, photo };
      if (changes.birthday) changes.birthday = { d: Math.min(changes.birthday.d, maxDay), m: changes.birthday.m };
      const result = await saveProfile(changes);
      if (result === 'queued') toast('Saved on this device. It will sync when you\'re back online.');
      if (onSaved) onSaved();
    });
  };

  return (
    <form class="stack lg" onSubmit={submit} noValidate>
      {camera && <CameraSheet title="Your photo" shape="square" facing="user" file={camera.file} onCapture={use} onClose={() => setCamera(false)} />}
      <div class="row">
        <Avatar name={name || '?'} uid={u && u.uid} photo={shownPhoto} size={84} />
        <div class="stack sm">
          <button type="button" class="btn sm" onClick={choose}><Icon name="camera" size={18} /> {shownPhoto ? 'Change photo' : 'Add a photo'}</button>
          {shownPhoto && <button type="button" class="link-btn small" onClick={() => setPhoto(null)}>Remove photo</button>}
          {!shownPhoto && <span class="small muted">Optional</span>}
        </div>
      </div>
      <div class="field">
        <label for="pf-name">Your name</label>
        <input id="pf-name" class="input" value={name} maxLength={40} required autoComplete="name" autoCapitalize="words"
          aria-invalid={nameError ? 'true' : undefined} aria-describedby={nameError ? 'pf-name-error' : undefined}
          placeholder="What your friends call you" onInput={(e) => { setName(e.currentTarget.value); if (nameError && e.currentTarget.value.trim()) setNameError(''); }} />
        {nameError && <span class="error-text" id="pf-name-error" role="alert">{nameError}</span>}
      </div>
      <fieldset class="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend class="label" style={{ fontSize: '14px', fontWeight: 700, padding: 0, marginBottom: '6px' }}>Birthday <span class="muted" style={{ fontWeight: 400 }}>(optional)</span></legend>
        <div class="row">
          <select class="select" aria-label="Birthday day" value={day} onChange={(e) => setDay(e.currentTarget.value)}>
            <option value="">Day</option>
            {Array.from({ length: maxDay }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
          </select>
          <select class="select" aria-label="Birthday month" value={month} onChange={(e) => setMonth(e.currentTarget.value)}>
            <option value="">Month</option>
            {MONTHS.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
          </select>
        </div>
        <span class="hint">Day and month only. We never ask for the year. People in your groups get a reminder a week before.</span>
      </fieldset>
      <button class="btn primary block" type="submit" disabled={busy}>{submitLabel}</button>
    </form>
  );
}
