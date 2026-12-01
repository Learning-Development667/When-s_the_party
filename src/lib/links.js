// Invite and party links: reading them safely and carrying their hints along.
// Pure, covered by unit tests (tests/unit/links.test.js).

/** decodeURIComponent that never throws: a link cut short ("...%2") keeps its raw text. */
export function safeDecode(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

/** Invite codes are 24 random letters, digits, - or _ (randomToken in util.js). Allow some slack. */
export const looksLikeInviteToken = (token) => /^[A-Za-z0-9_-]{20,64}$/.test(String(token || ''));

/** Accepts a full invite link or just the code. */
export function tokenFromInput(text) {
  const t = (text || '').trim();
  const m = /\/join\/([A-Za-z0-9_-]+)/.exec(t);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{10,64}$/.test(t) ? t : null;
}

/** Only the hints a link may carry: who sent it (by), the group (g) and a party (p). */
const HINT_KEYS = ['g', 'by', 'p'];
const HINT_MAX = { g: 60, by: 30, p: 80 };

/** Keeps just the known hints from a query string, trimmed to size: '?g=...&by=...' or ''. */
export function cleanHints(search) {
  let q;
  try { q = new URLSearchParams(String(search || '').split('#')[0]); } catch { return ''; }
  const out = new URLSearchParams();
  for (const k of HINT_KEYS) {
    const v = (q.get(k) || '').trim();
    if (v) out.set(k, v.slice(0, HINT_MAX[k]));
  }
  const s = out.toString();
  return s ? `?${s}` : '';
}

/** What a link says about itself: { group, by, party } (each may be empty). */
export function hintsFrom(search) {
  const q = new URLSearchParams(cleanHints(search));
  return { group: q.get('g') || '', by: q.get('by') || '', party: q.get('p') || '' };
}

/**
 * The address to open for a pasted invite: '/join/<code>' plus any hints the
 * pasted link carried (who sent it, which group), or null if it isn't a link.
 */
export function joinPathFromInput(text) {
  const token = tokenFromInput(text);
  if (!token) return null;
  let search = '';
  const t = (text || '').trim();
  const at = t.indexOf('?');
  if (at >= 0) search = cleanHints(t.slice(at).split('#')[0]);
  return `/join/${token}${search}`;
}

/** First name only, for "Olive invited you". */
export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/**
 * The owner's name for a group's public invite: the first word of the name they go by in the
 * group, worked out exactly as the security rules do (split at the first space), so the rules
 * can check it really is the owner's (beta round 4). '' when there's none to give.
 */
export const inviteOwnerName = (displayName) => String(displayName || '').split(' ')[0];

/**
 * The group's invite code carried on a shared party link (?j=CODE), or '' if there
 * isn't a proper one. It is the same code as the group's invite link, so the security
 * rules check it in the usual way: a reset code stops working here too.
 */
export function joinTokenFrom(search) {
  let q;
  try { q = new URLSearchParams(String(search || '').split('#')[0]); } catch { return ''; }
  const j = (q.get('j') || '').trim();
  return looksLikeInviteToken(j) ? j : '';
}

/** A party link's query, kept through sign in: its hints plus the invite code, if any. */
export function partySearch(search) {
  const hints = cleanHints(search);
  const j = joinTokenFrom(search);
  if (!j) return hints;
  return `${hints || '?'}${hints ? '&' : ''}j=${j}`;
}

/** The join page for a party link's invite code, with the party's hints: '/join/CODE?g=..&p=..', or null. */
export function joinPathFromParty(search) {
  const j = joinTokenFrom(search);
  return j ? `/join/${j}${cleanHints(search)}` : null;
}

/**
 * Where "Not you? Use a different account" goes once this account is signed out:
 * back to the same invite (or the party it came from), so the sign in page opens on it.
 */
export function switchAccountPath(token, { group = '', by = '', party = '', partyPath = '' } = {}) {
  if (!looksLikeInviteToken(token)) return '/';
  const q = new URLSearchParams();
  if (group) q.set('g', group);
  if (by) q.set('by', by);
  if (party) q.set('p', party);
  const hints = cleanHints(`?${q.toString()}`);
  if (/^\/c\/[A-Za-z0-9_-]{1,64}\/party\/[A-Za-z0-9_-]{1,64}$/.test(partyPath || '')) return `${partyPath}${partySearch(`${hints || '?'}&j=${token}`)}`;
  return `/join/${token}${hints}`;
}
