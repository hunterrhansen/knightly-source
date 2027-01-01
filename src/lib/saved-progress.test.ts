import type { GameFacts, Library } from './saved-games';
import { overviewOf } from './saved-progress';

const rated = (
  id: number,
  source: string,
  played_at: string,
  rating: number,
): GameFacts =>
  ({
    id,
    source,
    played_at,
    rated: true,
    opponent: 'Opponent',
    outcome: 'win',
    analysed: false,
    slips: [],
    stats: {
      rating,
      accuracy: null,
      edge: null,
      punished: [0, 0],
      phases: {},
      layers: {},
      tactics: 0,
      forcing: [0, 0],
      captures: [],
      clock: null,
    },
  }) as unknown as GameFacts;

test('a rating and its change come from one site’s games only, and a quiet site keeps its last rating', () => {
  const games = [
    rated(5, 'chesscom', '2026-12-30T12:00:00Z', 1060),
    rated(4, 'lichess', '2026-12-29T12:00:00Z', 1700),
    rated(3, 'chesscom', '2026-12-20T12:00:00Z', 1048),
    rated(2, 'lichess', '2026-11-02T12:00:00Z', 1690),
    rated(1, 'chesscom', '2026-11-01T12:00:00Z', 1040),
  ];
  const read = (list: GameFacts[]) =>
    overviewOf(
      {
        games: list,
        byId: new Map(list.map((game) => [game.id, game])),
        accounts: [],
        avatars: new Map(),
        reviews: new Map(),
        cards: new Map(),
        hidden: new Map(),
      } as Library,
      new Map(),
      '30d',
      new Date('2027-01-01T12:00:00Z'),
    );
  expect(read(games).site_ratings).toEqual([
    { source: 'chesscom', current: 1060, change: 20, best: 1060 },
    { source: 'lichess', current: 1700, change: 10, best: 1700 },
  ]);
  const quiet = read(games.filter(({ id }) => id !== 4));
  expect(quiet.site_ratings?.[1]).toEqual({
    source: 'lichess',
    current: 1690,
    change: null,
    best: null,
  });
  expect(quiet.rating_series.map(({ source }) => source)).toEqual([
    'chesscom',
    'chesscom',
  ]);
});
