// Name, optional photo and birthday (day and month only). Used at first sign in and in Settings.
import { useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Avatar, toast, useAction } from './kit.jsx';
import { MONTHS, daysInMonth } from '../lib/dates.js';
import { makeProfilePhoto, pickImage } from '../lib/images.js';
import { CameraSheet, canUseCamera } from './camera.jsx';
import { saveProfile } from '../store/profile.js';
import { user, profile, myPhoto } from '../store/session.js';

export function ProfileForm({ submitLabel = 'Save', onSaved }) {
  const p = profile.value;
  const u = user.value;
  const [name, setName] = useState((p && p.displayName) || (u && u.displayName) || '');
  const [day, setDay] = useState(p && p.birthday ? String(p.birthday.d) : '');
  const [month, setMonth] = useState(p && p.birthday ? String(p.birthday.m) : '');
  const [photo, setPhoto] = useState(undefined); // undefined = unchanged
  const [busy, run] = useAction();
  const shownPhoto = photo === undefined ? myPhoto.value : photo;
  // 2024 is a leap year, so 29 February is offered.
  const maxDay = month ? daysInMonth(2024, Number(month)) : 31;

  const [camera, setCamera] = useState(false);
  const use = async (source) => {
    try { setPhoto(await makeProfilePhoto(source)); }
    catch { toast('That photo couldn\'t be opened. Try a different one.', { bad: true }); }
  };
  const fromLibrary = async () => { const file = await pickImage(); if (file) use(file); };
  // The app's own camera where the phone allows it; otherwise the phone's photo picker.
  const choose = () => (canUseCamera() ? setCamera(true) : fromLibrary());
  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    run(async () => {
      const birthday = day && month ? { d: Math.min(Number(day), maxDay), m: Number(month) } : null;
      const result = await saveProfile({ displayName: name, birthday, photo });
      if (result === 'queued') toast('Saved on this device. It will sync when you\'re back online.');
      if (onSaved) onSaved();
    });
  };

  return (
    <form class="stack lg" onSubmit={submit}>
      {camera && <CameraSheet title="Your photo" shape="square" facing="user" onCapture={use} onLibrary={fromLibrary} onClose={() => setCamera(false)} />}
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
          placeholder="What your friends call you" onInput={(e) => setName(e.currentTarget.value)} />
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
        <span class="hint">Day and month only. We never ask for the year. People in your calendars get a reminder a week before.</span>
      </fieldset>
      <button class="btn primary block" type="submit" disabled={busy || !name.trim()}>{submitLabel}</button>
    </form>
  );
}
