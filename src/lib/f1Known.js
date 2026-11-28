// Seasons that have been announced but that the free F1 data service (api.jolpi.ca)
// hasn't loaded yet. Used only for a year the service returns nothing for, so as soon
// as it has the season, its data (with any changes) takes over.
// 2027: the official calendar announced on 16 September 2026 (24 rounds), Friday to Sunday.
// Same shape as parseF1: n = name, s = first day, e = race day, c = circuit.
export const KNOWN_F1 = [
  { n: 'Bahrain Grand Prix', s: '2027-03-12', e: '2027-03-14', c: 'Bahrain International Circuit' },
  { n: 'Saudi Arabian Grand Prix', s: '2027-03-19', e: '2027-03-21', c: 'Jeddah Corniche Circuit' },
  { n: 'Australian Grand Prix', s: '2027-04-02', e: '2027-04-04', c: 'Albert Park' },
  { n: 'Japanese Grand Prix', s: '2027-04-09', e: '2027-04-11', c: 'Suzuka' },
  { n: 'Chinese Grand Prix', s: '2027-04-16', e: '2027-04-18', c: 'Shanghai International Circuit' },
  { n: 'Miami Grand Prix', s: '2027-04-30', e: '2027-05-02', c: 'Miami International Autodrome' },
  { n: 'Canadian Grand Prix', s: '2027-05-21', e: '2027-05-23', c: 'Circuit Gilles Villeneuve' },
  { n: 'Monaco Grand Prix', s: '2027-06-04', e: '2027-06-06', c: 'Circuit de Monaco' },
  { n: 'Portuguese Grand Prix', s: '2027-06-18', e: '2027-06-20', c: 'Algarve International Circuit' },
  { n: 'British Grand Prix', s: '2027-07-02', e: '2027-07-04', c: 'Silverstone' },
  { n: 'Austrian Grand Prix', s: '2027-07-09', e: '2027-07-11', c: 'Red Bull Ring' },
  { n: 'Belgian Grand Prix', s: '2027-07-23', e: '2027-07-25', c: 'Spa-Francorchamps' },
  { n: 'Hungarian Grand Prix', s: '2027-07-30', e: '2027-08-01', c: 'Hungaroring' },
  { n: 'Italian Grand Prix', s: '2027-09-03', e: '2027-09-05', c: 'Monza' },
  { n: 'Spanish Grand Prix', s: '2027-09-10', e: '2027-09-12', c: 'Madring' },
  { n: 'Azerbaijan Grand Prix', s: '2027-09-24', e: '2027-09-26', c: 'Baku City Circuit' },
  { n: 'Turkish Grand Prix', s: '2027-10-01', e: '2027-10-03', c: 'Istanbul Park' },
  { n: 'Singapore Grand Prix', s: '2027-10-08', e: '2027-10-10', c: 'Marina Bay' },
  { n: 'United States Grand Prix', s: '2027-10-22', e: '2027-10-24', c: 'Circuit of the Americas' },
  { n: 'Mexico City Grand Prix', s: '2027-10-29', e: '2027-10-31', c: 'Autodromo Hermanos Rodriguez' },
  { n: 'São Paulo Grand Prix', s: '2027-11-05', e: '2027-11-07', c: 'Interlagos' },
  { n: 'Las Vegas Grand Prix', s: '2027-11-18', e: '2027-11-20', c: 'Las Vegas Strip Circuit' },
  { n: 'Qatar Grand Prix', s: '2027-12-03', e: '2027-12-05', c: 'Lusail International Circuit' },
  { n: 'Abu Dhabi Grand Prix', s: '2027-12-10', e: '2027-12-12', c: 'Yas Marina' },
];

/** Adds known races for any season the live data doesn't have yet. */
export function withKnownF1(races) {
  const have = new Set((races || []).map((r) => r && r.e && r.e.slice(0, 4)));
  const extra = KNOWN_F1.filter((r) => !have.has(r.e.slice(0, 4)));
  return [...(races || []), ...extra].sort((a, b) => (a.e < b.e ? -1 : 1));
}
