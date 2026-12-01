import { describe, expect, it } from 'vitest';
import { nextPartyLabel, voteSavedText } from '../../src/lib/srLabels.js';

describe('nextPartyLabel (beta round 5)', () => {
  it('names the group, date, time and how long to go', () => {
    expect(nextPartyLabel({ group: 'Uni lot', title: 'Ada birthday drinks', day: 'Saturday 19 December', time: '7:30pm', when: 'in 19 days' }))
      .toBe('Next party, Uni lot: Ada birthday drinks, Saturday 19 December at 7:30pm, in 19 days');
  });
  it('leaves the time out when there is none', () => {
    expect(nextPartyLabel({ group: 'Uni lot', title: 'Picnic', day: 'Sunday 20 December', time: '', when: 'tomorrow' }))
      .toBe('Next party, Uni lot: Picnic, Sunday 20 December, tomorrow');
  });
  it('says it has started once the countdown is done', () => {
    expect(nextPartyLabel({ group: 'G', title: 'T', day: 'Friday 4 December', time: '8pm UK time', when: 'today', now: true }))
      .toBe('Next party, G: T, Friday 4 December at 8pm UK time, it\'s party time');
  });
  it('has no em dashes', () => {
    expect(nextPartyLabel({ group: 'G', title: 'T', day: 'D', time: 'x', when: 'w' })).not.toMatch(/—/);
  });
});

describe('voteSavedText (beta round 5)', () => {
  it('says which vote was saved', () => {
    expect(voteSavedText('going', 'saved')).toBe('Your vote is Going. Saved.');
    expect(voteSavedText('cant', 'saved')).toBe('Your vote is Can\'t. Saved.');
    expect(voteSavedText('maybe', 'saved')).toBe('Your vote is Maybe. Saved.');
  });
  it('says when a vote is withdrawn', () => {
    expect(voteSavedText(null, 'saved')).toBe('Your vote is withdrawn. Saved.');
  });
  it('says when it is only on this phone so far', () => {
    expect(voteSavedText('going', 'queued')).toMatch(/^Your vote is Going\. It's saved on this phone/);
    expect(voteSavedText('going', 'queued')).toMatch(/back online\.$/);
  });
});
