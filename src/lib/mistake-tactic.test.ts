import { mistakeName } from '../chess/tactics';
import { mistakeTactic } from './mistake-tactic';
import type { SavedMove } from './saved-game-types';
import { gameFacts } from './saved-games';

const move = (fields: Partial<SavedMove>): SavedMove => ({
  ply: 1,
  color: 'white',
  is_user: true,
  san: 'Kh1',
  uci: 'g1h1',
  classification: 'blunder',
  eval_before: 0,
  eval_after: -500,
  eval_second: -20,
  ...fields,
});
const nameOf = (fields: Partial<SavedMove>, fen: string) => {
  const { pattern, side } = mistakeTactic(move(fields), fen);
  return mistakeName(pattern, side);
};
/** Black's knight can go to f3 or e2 and fork the king and queen. */
const forkable = '6k1/8/8/8/3n4/8/3Q4/6K1 w - - 0 30';

test('a blunder is named for the tactic it allowed, never as one you missed', () => {
  expect(
    nameOf(
      {
        san: 'Qc3',
        uci: 'd2c3',
        best_uci: 'd2d4',
        best_line: 'd2d4',
        reply_line: 'd4e2 g1f2 e2c3',
      },
      forkable,
    ),
  ).toBe('Allowed a fork');
});

test('a chance passed up is named for the tactic the solution plays', () => {
  expect(
    nameOf(
      {
        color: 'black',
        san: 'Kh8',
        uci: 'g8h8',
        classification: 'mistake',
        eval_before: -500,
        eval_after: 0,
        eval_second: 0,
        best_uci: 'd4f3',
        best_line: 'd4f3 g1f2 f3d2',
        reply_line: 'd2d4',
      },
      forkable.replace(' w ', ' b '),
    ),
  ).toBe('Missed a fork');
});

test('a fork that wins nothing has no name', () => {
  expect(
    nameOf(
      {
        san: 'Qc3',
        uci: 'd2c3',
        best_uci: 'd2d4',
        best_line: 'd2d4',
        reply_line: 'd4e2 g1f2 g8g7',
      },
      forkable,
    ),
  ).toBeUndefined();
});

test('being taken back after a capture is not a piece left loose', () => {
  const fen = '6k1/8/4p3/3n4/8/2N5/8/6K1 w - - 0 30';
  const capture = { san: 'Nxd5', uci: 'c3d5', best_uci: 'c3e4' };
  expect(
    nameOf({ ...capture, best_line: 'c3e4', reply_line: 'e6d5' }, fen),
  ).toBeUndefined();
});

test('a mistake with nothing much at stake is not called a tactic', () => {
  expect(
    nameOf(
      { eval_after: -150, best_uci: 'd2d4', reply_line: 'd4f3 h1g2 f3d2' },
      forkable,
    ),
  ).toBeUndefined();
});

test('a game analyzed before lines were kept keeps its old name', () => {
  const facts = gameFacts({
    source: 'chesscom',
    source_id: '1',
    white: 'me',
    black: 'Ann',
    start_fen: forkable,
    moves_san: 'Qc3',
    moves: [move({ san: 'Qc3', uci: 'd2c3', pattern: 'fork' })],
  });
  expect(facts).toMatchObject({
    patterns: { 1: 'fork' },
    sides: { 1: 'allowed' },
  });
});
