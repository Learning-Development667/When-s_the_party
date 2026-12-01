/**
 * In-app invites as shown on Home (beta round 2): with the group's real name and owner from
 * its own invite record (what joining actually joins), never just what the sender's invite
 * says, and without invites to a group that has closed or whose link has been reset.
 *   lookup(inv) -> { calName, ownerName } | null (dead: tidied away with drop) | undefined
 *                  (can't be checked right now: not shown until it can be)
 */
export async function checkInvites(list, lookup, drop) {
  const out = [];
  for (const inv of list) {
    const real = await lookup(inv);
    if (real === null) { drop(inv); continue; }
    if (!real) continue;
    out.push({ ...inv, calName: real.calName, ownerName: real.ownerName });
  }
  return out;
}

/**
 * Who sent an in-app invite, in words the receiver can trust (beta round 4). The name on the
 * invite is whatever the sender calls themselves, so it isn't shown as a fact: the sender is
 * named as they appear in a group the receiver is already in with them ("Eve, from Alice's
 * Get Together"), or called someone the receiver doesn't share a group with.
 *   known: { name, calName } from one of the receiver's groups, or null.
 * Returns { who, note }: who starts the sentence "... invited you to join"; note, when there,
 * is an extra line with the name the sender gave.
 */
export function inviteSender(inv, known) {
  const given = String((inv && inv.fromName) || '').trim();
  if (known && known.name) {
    return { who: known.calName ? `${known.name}, from ${known.calName},` : known.name, note: '' };
  }
  return { who: 'Someone you don\'t share a group with', note: given ? `They gave their name as ${given}.` : '' };
}

/**
 * In-app invites I've sent, sorted by whether they still work (beta round 4). An invite carries
 * the group's invite code as it was when it was sent, and joining checks the code, so once the
 * link has been reset (or someone removed, which resets it) an older invite is dead: it isn't
 * "waiting" any more and can be sent again.
 *   sent: [{ id, toUid?, toEmail?, token, fromUid }], token: the group's code now.
 * Returns { live: Set of uids and emails still waiting, dead: [the invites to send again] }.
 */
export function sentInvites(sent, token) {
  const live = new Set();
  const dead = [];
  for (const inv of sent || []) {
    const to = inv.toUid || inv.toEmail;
    if (!to) continue;
    if (token && inv.token === token) live.add(to); else dead.push(inv);
  }
  return { live, dead };
}
