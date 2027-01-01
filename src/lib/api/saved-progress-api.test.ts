import { gameFacts, type SavedGame } from '../saved-games';
import { createSavedRecords } from '../saved-records';
import type { SavedRecord } from './record-sync';
import { createSavedProgress } from './saved-progress-api';

const played: SavedGame = {
  source: 'chesscom',
  source_id: '1',
  white: 'me',
  black: 'Ann',
  opponent: 'Ann',
  user_color: 'white',
  user_outcome: 'loss',
  user_rating: 900,
  rated: true,
  played_at: '2026-12-01T10:00:00Z',
  moves_san: 'e4 e5',
  moves: [
    {
      ply: 1,
      color: 'white',
      is_user: true,
      san: 'e4',
      uci: 'e2e4',
      best_uci: 'd2d4',
      classification: 'blunder',
      win_pct_before: 50,
      win_pct_after: 20,
      pattern: 'other',
      layer: 'other',
    },
  ],
  analysis: { user_accuracy: 80 },
};
const setting = (key: string, value: unknown): SavedRecord => ({
  kind: 'setting',
  id: key,
  data: { key, value: JSON.stringify(value) },
});
const puzzles = (count: number, attempted_at: string): SavedRecord[] =>
  Array.from({ length: count }, (_, index) => ({
    kind: 'puzzle_attempt',
    id: `${attempted_at}/${index}`,
    data: {
      attempted_at,
      source: 'knightly',
      success: true,
      themes: ['mateIn1'],
    },
  }));

function open(records: SavedRecord[]) {
  const saved = createSavedRecords({
    owner: 'a',
    store: {
      open: async () => ({
        facts: [gameFacts(played)],
        records,
        changes: [],
        revision: 1,
        complete: true,
      }),
      game: async () => played,
      save: async () => {},
      rework: async () => {},
      change: async () => {},
      clear: async () => {},
    },
    fetchPage: async () => {
      throw new Error('offline');
    },
  });
  return createSavedProgress(saved, (work) => work());
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-05T20:00:00Z') });
});
afterEach(() => {
  jest.useRealTimers();
});

test('a single game is counted but not scored', async () => {
  const overview = await open([]).overview('30d');
  expect(overview.kpis.blunders_per_game).toBe(1);
  expect(overview.rating.current).toBe(900);
  // Too little to judge is no score, never a zero.
  expect(overview.skill_shape?.axes.map((axis) => axis.score)).toEqual([
    null,
    null,
    null,
    null,
    null,
  ]);
});

test('a post clears only on practice since you reached it, and stays cleared', async () => {
  const reached = {
    'board-vision': { entered: '2026-11-01', cleared: '2026-11-10' },
    'mate-in-one': { entered: '2026-11-10', cleared: null },
  };
  const at = async (count: number, day: string) => {
    const progress = open([
      setting('wards_reached', reached),
      ...puzzles(count, day),
    ]);
    // The second look reads what the first one saved.
    await progress.journey();
    const { wards } = await progress.journey();
    return wards?.find((ward) => ward.state === 'current')?.key;
  };
  expect(await at(36, '2026-11-09T12:00:00Z')).toBe('mate-in-one');
  expect(await at(35, '2026-11-11T12:00:00Z')).toBe('mate-in-one');
  expect(await at(36, '2026-11-11T12:00:00Z')).toBe('loose-pieces');
});
