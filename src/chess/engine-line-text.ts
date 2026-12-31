import { Chess, type Color } from 'chess.js';
import { pieceValues, tryUci } from './line-captures';

/** An evaluation for White: centipawns, or mate in N (negative for Black). */
type WhiteScore = { cp: number | null; mate: number | null };
/** A position's engine search: its score and best continuation, in UCI. */
export type Searched = { score: WhiteScore; line: readonly string[] };
type ExplainedLine = {
  start_fen: string;
  moves: string[];
  summary: string | null;
};
export type ExplainedLines = { best?: ExplainedLine; why?: ExplainedLine };

const MIN_PLIES = 4;
const MAX_PLIES = 8;

function material(board: Chess, side: Color): number {
  let total = 0;
  for (const piece of board.board().flat())
    if (piece && piece.type !== 'k')
      total += pieceValues[piece.type] * (piece.color === side ? 1 : -1);
  return total;
}

/** A readable length of `line`: after four moves it stops before the first
 * quiet one, so it never ends in the middle of an exchange. */
function trim(fen: string, line: readonly string[]): string[] {
  const board = new Chess(fen);
  const moves: string[] = [];
  for (const uci of line.slice(0, MAX_PLIES)) {
    const move = tryUci(board, uci);
    if (!move) break;
    if (moves.length >= MIN_PLIES && !move.captured && !/[+#]$/.test(move.san))
      break;
    moves.push(uci);
  }
  return moves;
}

const amounts: Record<number, string> = {
  1: 'a pawn',
  2: 'two pawns',
  3: 'a piece',
  4: 'a piece and a pawn',
  5: 'a rook',
  6: 'a rook and a pawn',
  9: 'the queen',
};
const amount = (points: number) =>
  amounts[points] ?? `${points} points of material`;

/** Each move as its explanation shows it, tagged with who plays it so the
 * screen can draw that side's piece: `[[b:Rb3]]`. */
function marks(fen: string, line: readonly string[]): string[] {
  const board = new Chess(fen);
  return line.flatMap((uci) => {
    const move = tryUci(board, uci);
    return move ? [`[[${move.color}:${move.san}]]`] : [];
  });
}

function explain(
  kind: 'best' | 'why',
  before: string,
  played: string,
  start: string,
  moves: string[],
  score: WhiteScore,
  opponent: string,
): string {
  const board = new Chess(before);
  const mover = board.turn();
  const held = material(board, mover);
  const end = new Chess(start);
  for (const uci of moves) tryUci(end, uci);
  const gained = material(end, mover) - held;
  const mate =
    score.mate === null ? null : mover === 'w' ? score.mate : -score.mate;
  const [playedMark] = marks(before, [played]);
  const line = marks(start, moves);
  const first = line[0];
  if (kind === 'best') {
    if (mate !== null && mate > 0)
      return `${first} mates in ${mate}: ${line.slice(0, 5).join(' ')}.`;
    if (gained > 0) {
      const tail = line.slice(1, 4).join(' ');
      return `${first} wins ${amount(gained)}${tail ? `, after ${tail}…` : '.'}`;
    }
    if (gained < 0)
      return `${first} gives up ${amount(-gained)} for a stronger position.`;
    return `${first} keeps the balance where it was, unlike ${playedMark}.`;
  }
  if (mate !== null && mate < 0)
    return `${playedMark} allows mate in ${-mate}, starting with ${first}.`;
  if (gained < 0)
    return `After ${playedMark}, ${opponent} plays ${first} and wins ${amount(-gained)}.`;
  if (gained > 0)
    return `${playedMark} wins ${amount(gained)}, but ${first} leaves you worse off than before.`;
  return `No material changes hands, but after ${first} your position is worse.`;
}

/** A move's best line (from the position before it) and why line (how the
 * opponent answers it). `search` gives each position's evaluation. */
export async function explainMove(
  before: string,
  played: string,
  opponent: string,
  search: (fen: string, position: 'before' | 'after') => Promise<Searched>,
): Promise<ExplainedLines> {
  const board = new Chess(before);
  if (!tryUci(board, played)) return {};
  const after = board.fen();
  const line = (kind: 'best' | 'why', start: string, found: Searched) => {
    const moves = trim(start, found.line);
    return {
      start_fen: start,
      moves,
      summary: moves.length
        ? explain(kind, before, played, start, moves, found.score, opponent)
        : null,
    };
  };
  const out: ExplainedLines = {};
  const best = await search(before, 'before');
  if (best.line.length) out.best = line('best', before, best);
  // Draws that need a claim still have an answer to show.
  const over =
    board.isCheckmate() ||
    board.isStalemate() ||
    board.isInsufficientMaterial();
  if (!over) {
    const why = await search(after, 'after');
    if (why.line.length) out.why = line('why', after, why);
  }
  return out;
}
