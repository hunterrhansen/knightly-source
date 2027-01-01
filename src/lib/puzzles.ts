import { Chess } from 'chess.js';
import { tryUci } from '../chess/line-captures';
import { readPuzzles } from './puzzle-file';
import { gameId } from './saved-games';

/** Lichess's puzzles, a share of which comes with the app
 * (scripts/puzzle-library.mjs, scripts/puzzle-openings.mjs), so practice works offline. */
export type Puzzle = {
  id: string;
  /** The position one move early: `moves` starts with the opponent's. */
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  /** The app's openings it came from, by course id. */
  openings: string[];
};
export type PuzzleLibrary = {
  puzzles: Puzzle[];
  byId: Map<string, Puzzle>;
  /** How hard each post's puzzles usually are, by the post's key. */
  difficulty: Record<string, number>;
};

let library: Promise<PuzzleLibrary> | undefined;
export function loadPuzzles(): Promise<PuzzleLibrary> {
  library ??= readPuzzles()
    .then((file) => {
      const puzzles = file.puzzles.split('\n').map((row): Puzzle => {
        const [
          id = '',
          fen = '',
          moves = '',
          rating = '',
          themes = '',
          openings,
        ] = row.split('|');
        return {
          id,
          fen: `${fen} 0 1`,
          moves: moves.split(' '),
          rating: Number(rating),
          themes: themes.split(' ').map((n) => file.themes[Number(n)] ?? ''),
          openings:
            openings?.split(' ').map((n) => file.openings[Number(n)] ?? '') ??
            [],
        };
      });
      return {
        puzzles,
        byId: new Map(puzzles.map((puzzle) => [puzzle.id, puzzle])),
        difficulty: file.difficulty,
      };
    })
    .catch((error) => {
      library = undefined;
      throw error;
    });
  return library;
}

/** Names a solution, so an answer can say which one it was attempting. */
export const lineKey = (fen: string, line: readonly string[]) =>
  gameId(`${fen} ${line.join(' ')}`)
    .toString(16)
    .padStart(16, '0');

/** A position as practice plays it: the opponent's move in, then the line. */
export function playedIn(fen: string, [first = '', ...line]: string[]) {
  const board = new Chess(fen);
  tryUci(board, first);
  return {
    fen_prev: fen,
    prev_uci: first,
    fen_before: board.fen(),
    color: board.turn() === 'w' ? ('white' as const) : ('black' as const),
    line,
    line_key: lineKey(board.fen(), line),
  };
}
export const servedPuzzle = ({ id, fen, moves, rating, themes }: Puzzle) => ({
  id,
  rating,
  themes,
  ...playedIn(fen, moves),
});

/** Puzzles this near the wanted rating come first, then ever further ones. */
const SPREADS = [150, 450, 10_000];
/** An untried puzzle on a theme (or any) near `target`; `seed` keeps the choice the
 * same however often it is asked. */
export function pickPuzzle(
  puzzles: readonly Puzzle[],
  theme: string | undefined,
  target: number,
  seed: string,
  fits: (puzzle: Puzzle) => boolean,
): Puzzle | undefined {
  const found = puzzles.filter(
    (puzzle) =>
      (theme === undefined || puzzle.themes.includes(theme)) &&
      // Back-rank mates are a tactic of their own.
      (theme !== 'mate' || !puzzle.themes.includes('backRankMate')) &&
      fits(puzzle),
  );
  for (const spread of SPREADS) {
    const near = found.filter(
      ({ rating }) => Math.abs(rating - target) <= spread,
    );
    if (near.length) return near[gameId(seed) % near.length];
  }
  return;
}
