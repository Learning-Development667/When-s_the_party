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
