import type { Chess, Color, PieceSymbol, Square } from 'chess.js';
import { pieceValues } from './line-captures';

/** A board as 64 squares, a1 first, for questions about who attacks what that
 * must also be asked with pieces lifted off. */
export type Squares = (Readonly<{
  type: PieceSymbol;
  color: Color;
}> | null)[];

const files = 'abcdefgh';
export const fileOf = (square: number) => square % 8;
export const rankOf = (square: number) => Math.floor(square / 8);
export const indexOf = (square: Square) =>
  files.indexOf(square[0] ?? '') + (Number(square[1]) - 1) * 8;
export const squareName = (square: number) =>
  `${files[fileOf(square)]}${rankOf(square) + 1}` as Square;
const at = (file: number, rank: number) =>
  file >= 0 && file < 8 && rank >= 0 && rank < 8 ? file + rank * 8 : undefined;
export const otherSide = (color: Color): Color => (color === 'w' ? 'b' : 'w');

export const squaresOf = (board: Chess): Squares =>
  board.board().reverse().flat();

const straight = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const diagonal = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
const leaps = [
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
] as const;
const rays: Partial<
  Record<PieceSymbol, readonly (readonly [number, number])[]>
> = {
  b: diagonal,
  r: straight,
  q: [...straight, ...diagonal],
};

export const valueAt = (squares: Squares, square: number) => {
  const piece = squares[square];
  return piece ? pieceValues[piece.type] : 0;
};

/** Every square the piece on `from` attacks, its own side's pieces included. */
export function attacksFrom(squares: Squares, from: number): number[] {
  const piece = squares[from];
  if (!piece) return [];
  const [file, rank] = [fileOf(from), rankOf(from)];
  const step = (moves: readonly (readonly [number, number])[]) =>
    moves.flatMap(([f, r]) => at(file + f, rank + r) ?? []);
  if (piece.type === 'n') return step(leaps);
  if (piece.type === 'k') return step([...straight, ...diagonal]);
  if (piece.type === 'p') {
    const forward = piece.color === 'w' ? 1 : -1;
    return step([
      [-1, forward],
      [1, forward],
    ]);
  }
  const reached: number[] = [];
  for (const [f, r] of rays[piece.type] ?? [])
    for (let distance = 1; distance < 8; distance++) {
      const square = at(file + f * distance, rank + r * distance);
      if (square === undefined) break;
      reached.push(square);
      if (squares[square]) break;
    }
  return reached;
}

export const squaresHolding = (
  squares: Squares,
  color: Color,
  type?: PieceSymbol,
) =>
  squares.flatMap((piece, square) =>
    piece?.color === color && (!type || piece.type === type) ? [square] : [],
  );

/** `color`'s pieces that attack `square`, pinned ones included. */
export const attackersOf = (squares: Squares, color: Color, square: number) =>
  squaresHolding(squares, color).filter((from) =>
    attacksFrom(squares, from).includes(square),
  );
export const isAttacked = (squares: Squares, color: Color, square: number) =>
  attackersOf(squares, color, square).length > 0;

const inLine = (a: number, b: number, c: number) =>
  (fileOf(b) - fileOf(a)) * (rankOf(c) - rankOf(a)) ===
  (rankOf(b) - rankOf(a)) * (fileOf(c) - fileOf(a));

/** Whether the piece on `square` is pinned to its king; with `to`, whether the
 * pin also stops it from going there. */
export function isPinned(
  squares: Squares,
  square: number,
  to?: number,
): boolean {
  const piece = squares[square];
  if (!piece || piece.type === 'k') return false;
  const king = squaresHolding(squares, piece.color, 'k')[0];
  if (king === undefined) return false;
  const lifted = [...squares];
  lifted[square] = null;
  const enemy = otherSide(piece.color);
  const pinned = attackersOf(lifted, enemy, king).some(
    (from) =>
      rays[squares[from]?.type ?? 'p'] &&
      inLine(king, square, from) &&
      !attacksFrom(squares, from).includes(king),
  );
  return pinned && (to === undefined || !inLine(king, square, to));
}
