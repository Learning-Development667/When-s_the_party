// A half-written party suggestion, kept on this phone so a reload (a cheaper Android phone
// often reloads the app after a trip to WhatsApp) doesn't lose it (beta round 5). One per
// person per group, kept for two days. Every storage call is wrapped: private browsing or full
// storage just means no draft.

const KEEP_MS = 2 * 24 * 60 * 60 * 1000;
const FIELDS = ['title', 'date', 'time', 'place', 'details', 'deadline'];

export const draftKey = (uid, calId) => `gt.partyDraft.${uid}.${calId}`;

const store = () => { try { return window.localStorage; } catch { return null; } };

/** Is there anything worth keeping? A name, a place or details typed. */
export const draftWorthKeeping = (form) => !!form && ['title', 'place', 'details'].some((k) => String(form[k] || '').trim());

/**
 * The draft for this person and group, or null: { title, date, time, place, details, deadline,
 * touchedDeadline }. A date or deadline already gone is left out, so the form picks fresh ones.
 */
export function loadDraft(uid, calId, { today = '', now = Date.now(), storage = store() } = {}) {
  if (!uid || !calId || !storage) return null;
  try {
    const raw = JSON.parse(storage.getItem(draftKey(uid, calId)) || 'null');
    if (!raw || typeof raw !== 'object' || !(raw.at > now - KEEP_MS)) {
      if (raw) storage.removeItem(draftKey(uid, calId));
      return null;
    }
    const out = {};
    for (const k of FIELDS) if (typeof raw[k] === 'string') out[k] = raw[k];
    if (today && out.date && out.date < today) { delete out.date; delete out.deadline; }
    if (today && out.deadline && out.deadline < today) delete out.deadline;
    out.touchedDeadline = !!raw.touchedDeadline && !!out.deadline;
    return draftWorthKeeping(out) ? out : null;
  } catch { return null; }
}

/** Keeps the form as it is now (or forgets it, if there's nothing worth keeping). */
export function saveDraft(uid, calId, form, { now = Date.now(), storage = store() } = {}) {
  if (!uid || !calId || !storage) return;
  try {
    if (!draftWorthKeeping(form)) { storage.removeItem(draftKey(uid, calId)); return; }
    const out = { at: now, touchedDeadline: !!form.touchedDeadline };
    for (const k of FIELDS) out[k] = String(form[k] || '');
    storage.setItem(draftKey(uid, calId), JSON.stringify(out));
  } catch { /* no draft, then */ }
}

export function clearDraft(uid, calId, { storage = store() } = {}) {
  if (!uid || !calId || !storage) return;
  try { storage.removeItem(draftKey(uid, calId)); } catch { /* ignore */ }
}
