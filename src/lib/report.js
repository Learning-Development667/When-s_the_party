// Report a person or a party (Apple's rule for apps where people share things, beta round 5).
// A report is a safety report in the feedback collection, which only Mark 1 Apps reads (in the
// Firebase console). It says which group, and which person or party, by their ids only.

/**
 * What a report adds to the feedback record. about: { calId, uid } for a person, or
 * { calId, partyId, uid } for a party (uid: who suggested it). me: my own id (never reported).
 */
export function reportFields(about, me = '') {
  if (!about || !about.calId) return {};
  const out = { calId: String(about.calId).slice(0, 40) };
  if (about.partyId) out.partyId = String(about.partyId).slice(0, 40);
  if (about.uid && about.uid !== me) out.aboutUid = String(about.uid).slice(0, 128);
  // The rules want a person or a party as well as the group.
  return out.partyId || out.aboutUid ? out : {};
}
