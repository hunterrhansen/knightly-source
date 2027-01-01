import { jobsAt } from './puzzle-settings';

const places = Array.from({ length: 10 }, (_, place) => place);
const yours = ['games', 'look', 'move'];

test.each([
  ['games', 10],
  ['mostly_games', 8],
  ['balanced', 5],
  ['mostly_lichess', 2],
  ['lichess', 0],
] as const)(
  'a lesson set to %s holds %i of your own positions',
  (mix, count) => {
    const first = places.map((place) => jobsAt(mix, place)[0] ?? '');
    expect(first.filter((job) => yours.includes(job))).toHaveLength(count);
  },
);

test('a place with nothing left tries its own kind before the other', () => {
  for (const place of places) {
    const [own, ...rest] = jobsAt('balanced', place).map((job) =>
      yours.includes(job),
    );
    const switches = rest.filter((kind, n) => kind !== (n ? rest[n - 1] : own));
    expect(switches).toHaveLength(1);
  }
});
