import { Chess, type Color, type Move } from 'chess.js';
import {
  attackersOf,
  indexOf,
  isPinned,
  otherSide,
  type Squares,
  squaresHolding,
  squaresOf,
  valueAt,
} from './board-attacks';
import { pieceValues, tryUci } from './line-captures';

/** Great and Brilliant moves. The rules are the retained backend's
 * (brilliance.py). Evaluations are centipawns from the mover's side. */

/** The second-best move still this good: nothing was critical. */
const WINNING_CP = 700;
const MATE_CP = 9000;
const GREAT_GAP = 10;

/** Pieces of `color` that could take, or take back, on `square`. */
function joining(squares: Squares, color: Color, square: number) {
  const defending = squares[square]?.color === color;
  const others =
    attackersOf(squares, otherSide(color), square).length - (defending ? 1 : 0);
  return attackersOf(squares, color, square).filter(
    (from) =>
      !isPinned(squares, from, square) &&
      !(squares[from]?.type === 'k' && others > 0),
  );
}
/** How many pieces of each side can join in, ones lined up behind included. */
function allJoining(squares: Squares, square: number): Record<Color, number[]> {
  const left = [...squares];
  const found: Record<Color, number[]> = { w: [], b: [] };
  for (;;) {
    const layer = (['w', 'b'] as const).map((color) =>
      found[color].length
        ? attackersOf(left, color, square)
        : joining(left, color, square),
    );
    if (!layer[0]?.length && !layer[1]?.length) return found;
    found.w.push(...(layer[0] ?? []));
    found.b.push(...(layer[1] ?? []));
    for (const from of layer.flat()) left[from] = null;
  }
}

/** Whether the piece on `square` can be left there. `captured` is the value of
 * what it just took. */
function isSafe(squares: Squares, square: number, captured = 0): boolean {
  const piece = squares[square];
  if (!piece) return true;
  const them = otherSide(piece.color);
  const direct = joining(squares, them, square);
  if (!direct.length) return true;
  const all = allJoining(squares, square);
  const [attackers, defenders] = [all[them], all[piece.color]];
  const value = pieceValues[piece.type];
  const lowest = Math.min(...direct.map((from) => valueAt(squares, from)));
  // Two minor pieces for a rook is a fair trade, not a sacrifice.
  if (
    piece.type === 'r' &&
    captured === 3 &&
    attackers.length === 1 &&
    defenders.length &&
    lowest === 3
  )
    return true;
  if (lowest < value) return false;
  if (attackers.length <= defenders.length) return true;
  return (
    (value < lowest &&
      defenders.some((from) => valueAt(squares, from) < lowest)) ||
    defenders.some((from) => squares[from]?.type === 'p')
  );
}
const unsafePieces = (squares: Squares, color: Color, captured = 0) =>
  squaresHolding(squares, color).filter(
    (square) =>
      !['p', 'k'].includes(squares[square]?.type ?? '') &&
      valueAt(squares, square) > captured &&
      !isSafe(squares, square, captured),
  );
const counterThreats = (
  squares: Squares,
  color: Color,
  threatened: number,
  value: number,
) =>
  unsafePieces(squares, color).filter(
    (square) => square !== threatened && valueAt(squares, square) >= value,
  );
const matesInOne = (board: Chess) =>
  board.moves().some((san) => san.endsWith('#'));
const after = (fen: string, { from, to, promotion }: Move) => {
  const board = new Chess(fen, { skipValidation: true });
  board.move({ from, to, ...(promotion && { promotion }) });
  return board;
};

/** Whether taking the piece on `threatened` costs the taker as much. */
function takingBackfires(
  fen: string,
  squares: Squares,
  threatened: number,
  capture: Move,
) {
  const value = valueAt(squares, threatened);
  const board = after(fen, capture);
  const left = squaresOf(board);
  return (
    counterThreats(left, capture.color, threatened, value).length > 0 ||
    (valueAt(left, threatened) >= value && !isSafe(left, threatened)) ||
    (value < pieceValues.q && matesInOne(board))
  );
}
/** En prise where it stands and wherever it can go. */
function isTrapped(fen: string, squares: Squares, square: number) {
  const piece = squares[square];
  if (!piece || isSafe(squares, square)) return false;
  const parts = fen.split(' ');
  parts[1] = piece.color;
  parts[3] = '-';
  const asked = parts.join(' ');
  const value = valueAt(squares, square);
  const already = counterThreats(squares, piece.color, square, value);
  return new Chess(asked, { skipValidation: true })
    .moves({ verbose: true })
    .filter((move) => indexOf(move.from) === square)
    .every((move) => {
      const board = after(asked, move);
      const left = squaresOf(board);
      const to = indexOf(move.to);
      const worse =
        counterThreats(left, piece.color, to, value).some(
          (threat) => !already.includes(threat),
        ) ||
        (value < pieceValues.q && matesInOne(board));
      return worse || !isSafe(left, to);
    });
}

function isBrilliant(
  fen: string,
  before: Squares,
  move: Move,
  played: Chess,
  cpAfter: number,
) {
  if (move.promotion || cpAfter < 0) return false;
  const left = squaresOf(played);
  const captured = move.captured ? pieceValues[move.captured] : 0;
  const wasUnsafe = unsafePieces(before, move.color);
  const unsafe = unsafePieces(left, move.color, captured);
  if (!unsafe.length) return false;
  if (!played.isCheck() && unsafe.length < wasUnsafe.length) return false;
  const now = played.fen();
  const replies = played.moves({ verbose: true });
  // Not a real sacrifice if every way of taking it backfires.
  if (
    unsafe.every((square) =>
      replies
        .filter((reply) => indexOf(reply.to) === square)
        .every((reply) => takingBackfires(now, left, square, reply)),
    )
  )
    return false;
  const wasTrapped = wasUnsafe.filter((square) =>
    isTrapped(fen, before, square),
  );
  const trapped = unsafe.filter((square) => isTrapped(now, left, square));
  return !(
    trapped.length === unsafe.length ||
    wasTrapped.includes(indexOf(move.from)) ||
    trapped.length < wasTrapped.length
  );
}

export type SpecialQuestion = {
  fen: string;
  uci: string;
  isBest: boolean;
  /** The mover's win chance before the move, and after the second choice. */
  winBefore: number;
  winSecond: number | undefined;
  cpAfter: number;
  cpSecond: number | undefined;
  rating: number | undefined;
  /** Squares whose piece got there by capturing: ever, and just now. */
  tookOn: string | undefined;
  justTook: string | undefined;
};
/** Whether a move that is the engine's best, or as good, was Brilliant or Great. */
export function specialMove(
  asked: SpecialQuestion,
): 'brilliant' | 'great' | undefined {
  const { fen, cpAfter, cpSecond, winSecond, rating } = asked;
  const board = new Chess(fen);
  // It had to be found: not winning anyway, not forced by a check.
  if ((cpSecond ?? cpAfter) >= WINNING_CP || board.isCheck()) return;
  const before = squaresOf(board);
  const takers = board
    .moves({ verbose: true })
    .filter((move) => move.captured && !move.isEnPassant());
  const move = tryUci(board, asked.uci);
  if (!move || move.promotion === 'q') return;
  if (isBrilliant(fen, before, move, board, cpAfter)) return 'brilliant';
  if (!asked.isBest || winSecond === undefined || cpAfter >= MATE_CP) return;
  if (move.captured && !move.isEnPassant()) {
    const another = takers.some(
      (other) =>
        other.to === move.to &&
        (other.from !== move.from || other.promotion !== move.promotion),
    );
    const free = move.to !== asked.tookOn && !isSafe(before, indexOf(move.to));
    if (move.to === asked.justTook || another || free) return;
  }
  const gap =
    rating === undefined
      ? GREAT_GAP
      : rating < 1200
        ? GREAT_GAP - 2
        : rating > 1800
          ? GREAT_GAP + 2
          : GREAT_GAP;
  return asked.winBefore - winSecond >= gap ? 'great' : undefined;
}
