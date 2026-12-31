import { Chess, type Color, type Move } from 'chess.js';
import {
  attacksFrom,
  fileOf,
  indexOf,
  rankOf,
  type Squares,
  squaresHolding,
  squaresOf,
} from './board-attacks';
import { tryUci } from './line-captures';

/** What is good about a quiet move, by board geometry (the retained backend's
 * positional.py). Only asked of moves the engine already likes. */

type Rule = (move: Move, before: Squares, after: Squares) => boolean;
/** Minor pieces still at home for a move to count as developing. */
const UNDEVELOPED = 2;
/** A knight's outpost is on the fifth rank or beyond. */
const OUTPOST_RANK = 4;

const homeOf = (color: Color) => (color === 'w' ? 0 : 7);
const isMinor = (type?: string) => type === 'n' || type === 'b';
const pawnsOnFile = (squares: Squares, file: number) =>
  squares.flatMap((piece, square) =>
    piece?.type === 'p' && fileOf(square) === file
      ? [{ color: piece.color, rank: rankOf(square) }]
      : [],
  );
const rooksJoined = (squares: Squares, color: Color) => {
  const [first, second, ...more] = squaresHolding(squares, color, 'r');
  return (
    first !== undefined &&
    second !== undefined &&
    !more.length &&
    attacksFrom(squares, first).includes(second)
  );
};

const ideas: Record<string, Rule> = {
  kingSafety: (move) => move.isKingsideCastle() || move.isQueensideCastle(),
  seventhRank: ({ piece, color, to }, before) => {
    const seventh = color === 'w' ? 6 : 1;
    if ((piece !== 'r' && piece !== 'q') || rankOf(indexOf(to)) !== seventh)
      return false;
    return before.some(
      (other, square) =>
        other &&
        other.color !== color &&
        ((other.type === 'p' && rankOf(square) === seventh) ||
          (other.type === 'k' && rankOf(square) === homeOf(other.color))),
    );
  },
  outpost: ({ piece, color, to }, before) => {
    const square = indexOf(to);
    const [file, rank] = [fileOf(square), rankOf(square)];
    const forward = color === 'w' ? 1 : -1;
    if (piece !== 'n' || (color === 'w' ? rank : 7 - rank) < OUTPOST_RANK)
      return false;
    const beside = [file - 1, file + 1].flatMap((next) =>
      pawnsOnFile(before, next),
    );
    return (
      !beside.some(
        (pawn) => pawn.color !== color && (pawn.rank - rank) * forward > 0,
      ) &&
      beside.some(
        (pawn) => pawn.color === color && pawn.rank === rank - forward,
      )
    );
  },
  openFile: ({ piece, color, from, to }, before) =>
    piece === 'r' &&
    from[0] !== to[0] &&
    pawnsOnFile(before, fileOf(indexOf(to))).every(
      (pawn) => pawn.color !== color,
    ),
  space: ({ piece, color, from, to, captured }, before, after) => {
    if (piece !== 'p' || captured) return false;
    const already = attacksFrom(before, indexOf(from));
    return attacksFrom(after, indexOf(to)).some((square) => {
      const target = after[square];
      return (
        !!target &&
        target.color !== color &&
        ['n', 'b', 'r'].includes(target.type) &&
        !already.includes(square)
      );
    });
  },
  development: ({ piece, color, from, to }, before) => {
    const home = homeOf(color);
    return (
      isMinor(piece) &&
      rankOf(indexOf(from)) === home &&
      rankOf(indexOf(to)) !== home &&
      before.filter(
        (other, square) =>
          rankOf(square) === home &&
          other?.color === color &&
          isMinor(other.type),
      ).length >= UNDEVELOPED
    );
  },
  connectedRooks: ({ color }, before, after) =>
    rooksJoined(after, color) && !rooksJoined(before, color),
};

/** Every idea `uci` carries, the most specific first. */
export function ideasOf(fen: string, uci: string): string[] {
  const board = new Chess(fen);
  const before = squaresOf(board);
  const move = tryUci(board, uci);
  if (!move) return [];
  const after = squaresOf(board);
  return Object.keys(ideas).filter((name) =>
    ideas[name]?.(move, before, after),
  );
}
