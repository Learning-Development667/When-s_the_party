// The wording of every notification. Pure functions, covered by unit tests.
// UK English, no em dashes.
import { fmtDay, fmtTime, daysInMonth } from '../../src/lib/dates.js';

// Trim by whole characters, so an emoji is never cut in half.
const trim = (s, n) => { const chars = Array.from(s); return chars.length > n ? chars.slice(0, n - 1).join('').trimEnd() + '…' : s; };

/** Today's date in the UK, as YYYY-MM-DD. */
export function londonToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** A Firestore timestamp as a UK calendar date. */
export const londonDate = (date) => londonToday(date);

export function directInvite({ from, calName }) {
  return {
    title: trim(`${from || 'A friend'} invited you`, 60),
    body: trim(`Join "${calName}" on The Get Together so you can find a date together. Tap to see it.`, 170),
  };
}

export function partyNominated({ calName, partyTitle, date, deadline, by }) {
  return {
    title: trim(`New party idea: ${partyTitle}`, 60),
    body: trim(`${by || 'Someone'} suggested ${fmtDay(date, { weekday: 'long' })} in ${calName}. Vote by ${fmtDay(deadline, { weekday: 'long' })}.`, 170),
  };
}

/**
 * A party's day and time for a push. The job can't know each phone's time zone, so the time
 * always says UK time, as the app does for friends abroad (beta round 4). It reads fine in the UK.
 */
export const partyWhen = (date, time) => `${fmtDay(date, { weekday: 'long', month: 'long' })}${time ? ` at ${fmtTime(time)} UK time` : ''}`;

export function partyConfirmed({ calName, partyTitle, date, time, place }) {
  const when = partyWhen(date, time);
  return {
    title: trim(`It's on! ${partyTitle}`, 60),
    body: trim(`${when}${place ? `, ${place}` : ''}. Tap to add it to your calendar. (${calName})`, 170),
  };
}

export function partyMoved({ calName, partyTitle, date, time, confirmed }) {
  const when = partyWhen(date, time);
  return {
    title: trim(`Moved: ${partyTitle}`, 60),
    body: trim(confirmed
      ? `It's now on ${when}. Update your calendar if you added it. (${calName})`
      : `Now suggested for ${when}, so replies were cleared. Tap to say if you can make it. (${calName})`, 170),
  };
}

export function partyReopened({ calName, partyTitle, date }) {
  return {
    title: trim(`Not confirmed yet: ${partyTitle}`, 60),
    body: trim(`${fmtDay(date, { weekday: 'long', month: 'long' })} is back to a vote in ${calName}, so it isn't definitely on. Tap to see.`, 170),
  };
}

export function partyCalledOff({ calName, partyTitle, date }) {
  return {
    title: trim(`Called off: ${partyTitle}`, 60),
    body: trim(`${partyTitle} on ${fmtDay(date, { weekday: 'long', month: 'long' })} isn't happening. Take it out of your calendar if you added it. (${calName})`, 170),
  };
}

export function voteClosing({ calName, partyTitle, date }) {
  return {
    title: trim(`Last call: ${partyTitle}`, 60),
    body: trim(`Voting closes in 24 hours for ${fmtDay(date, { weekday: 'long' })} in ${calName}. Are you in?`, 170),
  };
}

export function birthdaySoon({ name, date, calName, daysAway = 7 }) {
  const when = daysAway >= 7 ? 'a week away' : daysAway <= 1 ? 'tomorrow' : `in ${daysAway} days`;
  return {
    title: trim(`${name}'s birthday is ${when}`, 60),
    body: trim(`It's on ${fmtDay(date, { weekday: 'long', month: 'long' })}. Fancy planning something in ${calName}?`, 170),
  };
}

export function datesNudge({ calNames }) {
  const where = calNames.length === 1 ? calNames[0] : calNames.length === 2 ? `${calNames[0]} and ${calNames[1]}` : 'your groups';
  return {
    title: 'Still free on those dates?',
    body: trim(`It's been a while since you updated your dates. A quick check helps ${where} plan the next get together.`, 170),
  };
}

/** Birthday keys ("MM-DD") to look for on a date. 29 February birthdays are remembered on the 28th in other years. */
export function birthdayKeysFor(ymd) {
  const y = Number(ymd.slice(0, 4));
  const key = ymd.slice(5);
  return key === '02-28' && daysInMonth(y, 2) === 28 ? ['02-28', '02-29'] : [key];
}

/** Which members should get a push: opted in, with a device, and not the person who caused it. */
export function recipientsFor(users, pref, exclude = []) {
  const out = [];
  for (const u of users) {
    if (!u || exclude.includes(u.uid)) continue;
    const notify = u.notify || {};
    if (notify[pref] === false) continue;
    const tokens = Object.values(u.fcmTokens || {}).map((t) => t && t.token).filter(Boolean);
    if (tokens.length) out.push({ uid: u.uid, tokens });
  }
  return out;
}
