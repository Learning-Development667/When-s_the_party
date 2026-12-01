// Home: the order of "My groups" and the "What's next" steps. Pure, covered by
// unit tests (tests/unit/homeGroups.test.js).

/** A group I made (or my own Get Together), as opposed to one I joined. */
export const isMine = (cal, { me, homeCalId }) => !cal.data || cal.data.ownerId === me || cal.id === homeCalId;

const nameOf = (cal) => (cal.data && cal.data.name) || '';

/**
 * My groups in order: my own groups that have other people in them (my own Get Together
 * first), then the groups I joined, then my own groups that are still just me. A friend
 * who only joined sees the group they came for at the top, not an empty one made for them.
 * counts: group id -> how many people are in it (a group is only "just me" once we know).
 */
export function orderGroups(list, { me, homeCalId, counts = {} }) {
  const homeFirst = (a, b) => (b.id === homeCalId) - (a.id === homeCalId) || nameOf(a).localeCompare(nameOf(b));
  const mine = list.filter((c) => isMine(c, { me, homeCalId }));
  const solo = mine.filter((c) => counts[c.id] === 1).sort(homeFirst);
  const shared = mine.filter((c) => !solo.includes(c)).sort(homeFirst);
  const joined = list.filter((c) => !mine.includes(c)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  return [...shared, ...joined, ...solo];
}

/**
 * The "What's next" steps. Someone who made a group: add your dates, invite your group
 * (ticked only once one of MY groups has someone else in it), pick a date. Someone who
 * has only joined other people's groups: joined, add your dates, you're all set.
 */
export function startSteps(list, { me, homeCalId, counts = {}, hasDates = false, hasParty = false }) {
  const others = (c) => (counts[c.id] || 0) > 1;
  const ownGrouped = list.some((c) => isMine(c, { me, homeCalId }) && others(c));
  const joinedGrouped = list.some((c) => !isMine(c, { me, homeCalId }) && others(c));
  if (!ownGrouped && joinedGrouped) {
    return [
      { key: 'joined', label: 'Join a group', done: true },
      { key: 'dates', label: 'Add your dates', done: !!hasDates },
      { key: 'set', label: 'You\'re all set', done: !!hasDates },
    ];
  }
  return [
    { key: 'dates', label: 'Add your dates', done: !!hasDates },
    { key: 'invite', label: 'Invite your group', done: ownGrouped },
    { key: 'pick', label: 'Pick a date', done: !!hasParty },
  ];
}
