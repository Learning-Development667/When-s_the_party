import { describe, it, expect } from 'vitest';
import { KNOWN_F1, withKnownF1 } from '../../src/lib/f1Known.js';
import { dowOf } from '../../src/lib/dates.js';

describe('announced F1 seasons', () => {
  it('2027 has 24 rounds, Friday to Sunday (Las Vegas Thursday to Saturday)', () => {
    expect(KNOWN_F1.filter((r) => r.e.startsWith('2027'))).toHaveLength(24);
    for (const r of KNOWN_F1) {
      if (r.n.startsWith('Las Vegas')) { expect(dowOf(r.e)).toBe(6); continue; }
      expect(dowOf(r.s)).toBe(5);
      expect(dowOf(r.e)).toBe(0);
    }
  });
  it('fills in only a season the live data is missing', () => {
    const live2026 = [{ n: 'Abu Dhabi Grand Prix', s: '2026-12-04', e: '2026-12-06', c: '' }];
    expect(withKnownF1(live2026)).toHaveLength(25);
    const live2027 = [{ n: 'Bahrain Grand Prix', s: '2027-03-12', e: '2027-03-14', c: '' }];
    expect(withKnownF1(live2027)).toHaveLength(1);
  });
});
