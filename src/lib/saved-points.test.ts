import type { SavedRecord } from './api/record-sync';
import { isPerfectDay, pointsTotals } from './saved-points';

const at = '2026-12-12T18:00:00Z';
const map = (records: SavedRecord[]) =>
  new Map(records.map((record) => [`${record.kind}/${record.id}`, record]));
const puzzle = (id: string, data: SavedRecord['data']): SavedRecord => ({
  kind: 'puzzle_attempt',
  id: `knightly/${id}`,
  data: { source: 'knightly', puzzle_id: id, attempted_at: at, ...data },
});
const review = (id: string, data: SavedRecord['data']): SavedRecord => ({
  kind: 'card_review',
  id,
  data: { game: 'g', ply: 1, reviewed_at: at, ...data },
});

test('lifetime points add saved points, base points for older answers and perfect days', () => {
  const totals = pointsTotals(
    map([
      puzzle('new', { success: true, points: 85 }),
      puzzle('old', { success: true }),
      puzzle('missed', { success: false, points: 0 }),
      puzzle('missed/retry', {
        source: 'knightly_retry',
        puzzle_id: 'missed',
        success: true,
        points: 20,
      }),
      // Solved on Lichess, not here.
      puzzle('elsewhere', { source: 'lichess', success: true }),
      review('g/1/2026-12-11', { correct: true }),
      review('g/1/2026-12-12', { correct: true, points: 80 }),
      { kind: 'day', id: '2026-12-12', data: { perfect: true } },
    ]),
  );
  expect(totals).toEqual({
    points: 85 + 60 + 20 + 75 + 80 + 50,
    puzzles: 3,
    mistakes: 1,
  });
});

test('a perfect day has at least five answers, every one a first try', () => {
  const right = ['a', 'b', 'c', 'd', 'e'].map((id) =>
    puzzle(id, { success: true }),
  );
  const day = '2026-12-12';
  expect(isPerfectDay(map(right), day)).toBe(true);
  expect(isPerfectDay(map(right.slice(1)), day)).toBe(false);
  expect(
    isPerfectDay(map([...right, review('g/1', { correct: false })]), day),
  ).toBe(false);
});
