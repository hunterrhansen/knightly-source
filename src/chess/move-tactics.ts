import { Chess, type Color, type Move } from 'chess.js';
import {
  attackersOf,
  attacksFrom,
  fileOf,
  indexOf,
  isAttacked,
  isPinned,
  otherSide,
  rankOf,
  type Squares,
  squareName,
  squaresHolding,
  squaresOf,
  valueAt,
} from './board-attacks';
import { captures, pieceValues, tryUci } from './line-captures';

/** The tactic a move or line carries out, by board geometry. The names are
 * Lichess's puzzle themes and the rules the retained backend's (patterns.py). */

/** A fork or discovered attack has to hit at least a minor piece. */
const TARGET = 3;
/** Five of one side's moves, about as long as one combination runs. */
const LINE_PLIES = 10;
const HEAVY = 5;
/** A line has to win a piece for a pawn, or mate, to be a tactic. */
const WINS = 2;

/** Pieces of `side` that the one on `square` attacks and could win. */
function targets(squares: Squares, square: number, side: Color) {
  const attacker = valueAt(squares, square);
  return attacksFrom(squares, square).filter((to) => {
    const piece = squares[to];
    const value = valueAt(squares, to);
    return (
      piece?.color === side &&
      (piece.type === 'k' ||
        value > attacker ||
        (value >= TARGET && !isAttacked(squares, side, to)))
    );
  });
}
const pinnedCount = (squares: Squares, side: Color) =>
  squaresHolding(squares, side).filter(
    (square) => valueAt(squares, square) >= TARGET && isPinned(squares, square),
  ).length;

/** Mated along the back rank, shut in by its own pieces. */
function backRank(squares: Squares, side: Color) {
  const king = squaresHolding(squares, side, 'k')[0] ?? 0;
  const home = side === 'w' ? 0 : 7;
  if (rankOf(king) !== home) return false;
  const along = attackersOf(squares, otherSide(side), king).some(
    (from) =>
      rankOf(from) === home && ['r', 'q'].includes(squares[from]?.type ?? ''),
  );
  const up = king + (side === 'w' ? 8 : -8);
  const ahead = [up - 1, up, up + 1].filter(
    (square) =>
      rankOf(square) === rankOf(up) &&
      Math.abs(fileOf(square) - fileOf(king)) <= 1,
  );
  return along && ahead.every((square) => squares[square]?.color === side);
}
function smothered(squares: Squares, side: Color) {
  const king = squaresHolding(squares, side, 'k')[0] ?? 0;
  const checks = attackersOf(squares, otherSide(side), king);
  return (
    checks.length === 1 &&
    squares[checks[0] ?? 0]?.type === 'n' &&
    attacksFrom(squares, king).every((to) => squares[to]?.color === side)
  );
}
/** A check with a piece of `side` behind the king on the same line. */
function skewers(squares: Squares, from: number, side: Color) {
  if (!['b', 'r', 'q'].includes(squares[from]?.type ?? '')) return false;
  const king = squaresHolding(squares, side, 'k')[0];
  if (king === undefined || !attacksFrom(squares, from).includes(king))
    return false;
  const step = [
    Math.sign(fileOf(king) - fileOf(from)),
    Math.sign(rankOf(king) - rankOf(from)),
  ] as const;
  let [file, rank] = [fileOf(king) + step[0], rankOf(king) + step[1]];
  while (file >= 0 && file < 8 && rank >= 0 && rank < 8) {
    const piece = squares[file + rank * 8];
    if (piece) return piece.color === side && pieceValues[piece.type] >= TARGET;
    file += step[0];
    rank += step[1];
  }
  return false;
}
/** An attacked, undefended piece of `them` with every flight square covered. */
function traps(after: Chess, squares: Squares, me: Color) {
  const them = otherSide(me);
  return squaresHolding(squares, them).some((square) => {
    if (
      squares[square]?.type === 'k' ||
      valueAt(squares, square) < TARGET ||
      !isAttacked(squares, me, square) ||
      isAttacked(squares, them, square)
    )
      return false;
    const flights = after.moves({
      verbose: true,
      square: squareName(square),
    });
    return (
      flights.length > 0 &&
      flights.every((move) => isAttacked(squares, me, indexOf(move.to)))
    );
  });
}

/** The tactic `uci` carries out against the other side, if any. */
export function tacticOf(fen: string, uci: string): string | undefined {
  const board = new Chess(fen);
  const before = squaresOf(board);
  const move = tryUci(board, uci);
  return move && tacticPlayed(before, move, board);
}
function tacticPlayed(
  before: Squares,
  move: Move,
  after: Chess,
): string | undefined {
  const me = move.color;
  const them = otherSide(me);
  const [from, to] = [indexOf(move.from), indexOf(move.to)];
  const squares = squaresOf(after);
  if (after.isCheckmate()) {
    if (smothered(squares, them)) return 'smotheredMate';
    return backRank(squares, them) ? 'backRankMate' : 'mate';
  }
  if (targets(squares, to, them).length >= 2) return 'fork';
  if (pinnedCount(squares, them) > pinnedCount(before, them)) return 'pin';
  if (skewers(squares, to, them)) return 'skewer';
  /** Their heavy pieces attacked by one that is not `mover`. */
  const hit = (position: Squares, mover: number) =>
    squaresHolding(position, them).filter(
      (square) =>
        valueAt(position, square) >= HEAVY &&
        attackersOf(position, me, square).some((from) => from !== mover),
    );
  const already = hit(before, from);
  if (hit(squares, to).some((square) => !already.includes(square)))
    return 'discoveredAttack';
  if (traps(after, squares, me)) return 'trappedPiece';
  if (move.promotion) return 'promotion';
  if (move.isEnPassant()) return 'enPassant';
  if (move.piece === 'p' && (me === 'w' ? rankOf(to) >= 6 : rankOf(to) <= 1))
    return 'advancedPawn';
  if (
    move.captured &&
    pieceValues[move.captured] >= TARGET &&
    !isAttacked(before, them, to)
  )
    return 'hangingPiece';
  return undefined;
}

/** Which tactic a line is about when it carries several. A loose piece is
 * last: almost any combination takes something along the way. */
const decisive = [
  'mate',
  'smotheredMate',
  'backRankMate',
  'fork',
  'pin',
  'skewer',
  'discoveredAttack',
  'trappedPiece',
  'promotion',
  'enPassant',
  'advancedPawn',
  'hangingPiece',
];
/** The tactic the side to move wins with in `line`: a shape that wins nothing
 * has no name. `given` is what the other side has just taken. */
export function winningTactic(
  fen: string,
  line: readonly string[],
  given = 0,
): string | undefined {
  // First, because most lines win nothing and naming a tactic is slow.
  const end = new Chess(fen);
  const me = end.turn();
  const { gained } = captures(end, line, LINE_PLIES);
  const wins = gained[me] - gained[otherSide(me)] - given >= WINS;
  if (!wins && !(end.isCheckmate() && end.turn() !== me)) return;
  const board = new Chess(fen);
  const found = new Set<string>();
  for (const [index, uci] of line.slice(0, LINE_PLIES).entries()) {
    const before = squaresOf(board);
    const move = tryUci(board, uci);
    if (!move) break;
    const tactic = index % 2 === 0 && tacticPlayed(before, move, board);
    // A piece taken later in a line is rarely what the line is about.
    if (tactic && (index === 0 || tactic !== 'hangingPiece')) found.add(tactic);
  }
  const name = decisive.find((tactic) => found.has(tactic));
  return wins || /mate/i.test(name ?? '') ? name : undefined;
}

/** Whether `uci` takes a minor piece or more that the other side left loose,
 * and cannot be taken back. */
export function takesLoosePiece(fen: string, uci: string): boolean {
  const board = new Chess(fen);
  const before = squaresOf(board);
  const move = tryUci(board, uci);
  if (!move?.captured || move.isEnPassant()) return false;
  const them = otherSide(move.color);
  const to = indexOf(move.to);
  return (
    pieceValues[move.captured] >= TARGET &&
    !isAttacked(before, them, to) &&
    !isAttacked(squaresOf(board), them, to)
  );
}
