import { describe, expect, it } from 'vitest';
import { orderGroups, startSteps } from '../../src/lib/homeGroups.js';

const me = 'rex';
const cal = (id, ownerId, name) => ({ id, data: { ownerId, name } });
const home = cal('home', me, "Rex's Get Together");
const olive = cal('olive', 'olive', "Olive's Get Together");
const book = cal('book', 'sam', 'Book club');

describe('Home: the order of My groups', () => {
  it('a friend who only joined sees the group they came for above their own empty one', () => {
    const order = orderGroups([home, olive, book], { me, homeCalId: 'home', counts: { home: 1, olive: 5, book: 3 } });
    expect(order.map((c) => c.id)).toEqual(['book', 'olive', 'home']);
  });
  it('my own group comes first once someone else is in it', () => {
    const order = orderGroups([olive, home], { me, homeCalId: 'home', counts: { home: 2, olive: 5 } });
    expect(order.map((c) => c.id)).toEqual(['home', 'olive']);
  });
  it('keeps my own group first until the counts are known', () => {
    expect(orderGroups([olive, home], { me, homeCalId: 'home' }).map((c) => c.id)).toEqual(['home', 'olive']);
  });
  it('my own Get Together leads my own groups, then by name', () => {
    const extra = cal('xmas', me, 'Christmas do');
    const order = orderGroups([extra, olive, home], { me, homeCalId: 'home', counts: { home: 3, xmas: 2, olive: 4 } });
    expect(order.map((c) => c.id)).toEqual(['home', 'xmas', 'olive']);
  });
});

describe("Home: What's next steps", () => {
  it('someone who only joined is never told they invited their group', () => {
    const steps = startSteps([home, olive], { me, homeCalId: 'home', counts: { home: 1, olive: 5 }, hasDates: false });
    expect(steps.map((s) => s.key)).toEqual(['joined', 'dates', 'set']);
    expect(steps.map((s) => s.done)).toEqual([true, false, false]);
    expect(steps.some((s) => s.label === 'Invite your group')).toBe(false);
    expect(steps[2].label).toBe('You\'re all set');
  });
  it('and is all set once their dates are in', () => {
    const steps = startSteps([home, olive], { me, homeCalId: 'home', counts: { home: 1, olive: 5 }, hasDates: true });
    expect(steps.every((s) => s.done)).toBe(true);
  });
  it('an organiser ticks "Invite your group" only when their own group has someone else in it', () => {
    const alone = startSteps([home], { me, homeCalId: 'home', counts: { home: 1 }, hasDates: true });
    expect(alone.map((s) => [s.key, s.done])).toEqual([['dates', true], ['invite', false], ['pick', false]]);
    const grouped = startSteps([home, olive], { me, homeCalId: 'home', counts: { home: 2, olive: 5 }, hasDates: true, hasParty: true });
    expect(grouped.map((s) => [s.key, s.done])).toEqual([['dates', true], ['invite', true], ['pick', true]]);
  });
});
