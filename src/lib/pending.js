// Links opened before signing in, remembered on this device so the person lands
// back on them once they're in (an Apple or Google sign in can drop the address).
import { cleanHints, hintsFrom, joinTokenFrom, partySearch } from './links.js';

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* ignore */ } };
const drop = (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } };

/** An invite that arrived before the person had signed in, with its hints (?g&by). */
const JOIN_KEY = 'gt.pendingJoin';
const JOIN_HINTS_KEY = 'gt.pendingJoinHints';
export const pendingJoin = {
  get() { return read(JOIN_KEY); },
  /** The stored hints as a query string ('' if none). */
  search() { return read(JOIN_HINTS_KEY) || ''; },
  set(token, search = '') {
    // A new link replaces the old one, hints and all; the same link keeps hints it already had.
    const hints = cleanHints(search);
    if (read(JOIN_KEY) !== token || hints) write(JOIN_HINTS_KEY, hints);
    write(JOIN_KEY, token);
  },
  clear() { drop(JOIN_KEY); drop(JOIN_HINTS_KEY); },
};

/** A party link opened while signed out: /c/<cal>/party/<id>, plus its hints and invite code (?j). */
const PATH_KEY = 'gt.pendingPath';
export const pendingPath = {
  get() {
    const p = read(PATH_KEY) || '';
    // Only ever our own party pages, never somewhere else.
    return /^\/c\/[A-Za-z0-9_-]{1,64}\/party\/[A-Za-z0-9_-]{1,64}(\?[^#]*)?$/.test(p) ? p : null;
  },
  set(pathname, search = '') { write(PATH_KEY, `${pathname}${partySearch(search)}`); },
  /** The group invite code the saved party link carries ('' if none). */
  joinToken() { return joinTokenFrom((this.get() || '').replace(/^[^?]*/, '')); },
  clear() { drop(PATH_KEY); },
};

/**
 * A party seen from outside its group: once I join that group, open the party
 * rather than the group's front page. Forgotten after a week.
 */
const AFTER_JOIN_KEY = 'gt.afterJoin';
const PARTY_PATH = /^\/c\/([A-Za-z0-9_-]{1,64})\/party\/[A-Za-z0-9_-]{1,64}$/;
const savedFor = (calId, now) => {
  let saved = null;
  try { saved = JSON.parse(read(AFTER_JOIN_KEY) || 'null'); } catch { saved = null; }
  if (!saved || saved.calId !== calId) return undefined;
  const fresh = typeof saved.at === 'number' && now - saved.at < 7 * 86400000;
  return fresh && PARTY_PATH.test(saved.path) ? saved.path : null;
};
export const afterJoin = {
  set(path, now = Date.now()) {
    const m = PARTY_PATH.exec(path || '');
    if (m) write(AFTER_JOIN_KEY, JSON.stringify({ calId: m[1], path, at: now }));
  },
  /** The party waiting for calId, without forgetting it, or null. */
  peek(calId, now = Date.now()) { return savedFor(calId, now) || null; },
  /** The party to open after joining calId (and forget it), or null. */
  take(calId, now = Date.now()) {
    const path = savedFor(calId, now);
    if (path === undefined) return null;
    drop(AFTER_JOIN_KEY);
    return path;
  },
};

/**
 * What an invite or party link says about itself: { group, by, party }. Read from the
 * address, else from what was saved before sign in (when Apple or Google dropped it).
 * With a token, saved invite hints are only used for that same invite.
 */
export function linkHints({ token = null, search = typeof location !== 'undefined' ? location.search : '' } = {}) {
  const here = hintsFrom(search);
  if (here.group || here.by || here.party) return here;
  const waiting = pendingJoin.get();
  if (waiting && (!token || token === waiting)) return hintsFrom(pendingJoin.search());
  if (token) return here;
  return hintsFrom((pendingPath.get() || '').replace(/^[^?]*/, ''));
}
