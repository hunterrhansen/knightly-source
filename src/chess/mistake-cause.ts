import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { captures, pieceValues, tryUci } from './line-captures';
import type { Principle } from './mistake-layers';
import { pieceNames } from './position';

/** What the analysis stored about a mistake: what the opponent threatened
 * before it, and the engine's answer to it. Mate is for White. */
export type CauseFacts = {
  threats?: { uci: string; line?: string[]; mate?: unknown }[] | null;
  refutation?: { line?: string[] | null; mate?: number | null } | null;
};
type CauseKind = 'missedThreat' | 'backRank' | 'loosePiece';
export type MistakeCause = {
  cause_kind: CauseKind;
  cause_text: string;
  reply_uci: string;
  reply_san: string;
};

const REPLY_PLIES = 6;
/** Net points that make a line a loss: a piece for a pawn, or the exchange. */
const LOSS = 2;
const MAX_TEXT = 120;
const other = (side: Color): Color => (side === 'w' ? 'b' : 'w');

/** What the side to move nets over `line`. */
function net(fen: string, line: readonly string[]): number {
  const board = new Chess(fen);
  const side = board.turn();
  const { gained } = captures(board, line, REPLY_PLIES);
  return gained[side] - gained[other(side)];
}

function missedThreat(
  before: string,
  threats: NonNullable<CauseFacts['threats']>,
  after: string,
  line: readonly string[],
  reply: { uci: string; san: string },
  mates: boolean,
): string | undefined {
  const threat = threats.find((item) => item.uci === reply.uci);
  if (!threat || !(mates || net(after, line) >= LOSS)) return;
  if (threat.mate)
    return `They were threatening mate with ${reply.san}, and your move didn't stop it.`;
  // The threat stood before the move, so it is counted as if you had passed.
  const parts = before.split(' ');
  const them = other(parts[1] as Color);
  parts[1] = them;
  parts[3] = '-';
  const { gained, taken } = captures(
    new Chess(parts.join(' ')),
    threat.line ?? [threat.uci],
    REPLY_PLIES,
  );
  const won = gained[them] - gained[other(them)];
  let prize: PieceSymbol | undefined;
  for (const piece of taken[them])
    if (
      pieceValues[piece] <= won &&
      (!prize || pieceValues[piece] > pieceValues[prize])
    )
      prize = piece;
  return prize
    ? `They were already threatening ${reply.san} to win your ${pieceNames[prize]}. Your move didn't stop it.`
    : `They were already threatening ${reply.san}. Your move didn't stop it.`;
}

/** Mate along the king's home rank, shut in by its own pieces. */
function isBackRankMate(board: Chess): boolean {
  if (!board.isCheckmate()) return false;
  const side = board.turn();
  const [king] = board.findPiece({ type: 'k', color: side });
  const home = side === 'w' ? '1' : '8';
  if (!king || king[1] !== home) return false;
  if (
    !board
      .attackers(king, other(side))
      .some(
        (square) =>
          square[1] === home &&
          ['r', 'q'].includes(board.get(square)?.type ?? ''),
      )
  )
    return false;
  const file = king.charCodeAt(0);
  return [file - 1, file, file + 1]
    .filter((code) => code >= 97 && code <= 104)
    .every(
      (code) =>
        board.get(
          `${String.fromCharCode(code)}${side === 'w' ? 2 : 7}` as Square,
        )?.color === side,
    );
}

function backRank(
  after: string,
  line: readonly string[],
  san: string,
  mateIn: number,
): string | undefined {
  const board = new Chess(after);
  for (const uci of line) if (!tryUci(board, uci) || board.isCheckmate()) break;
  if (!isBackRankMate(board)) return;
  return mateIn === 1
    ? `Your king had no escape square off the back rank: ${san} is mate.`
    : `Your king had no escape square off the back rank, so ${san} leads to mate.`;
}

type Loose =
  | { kind: 'undefended' }
  | { kind: 'cheaper'; attacker: PieceSymbol }
  | { kind: 'outnumbered'; attackers: number; defenders: number };

/** Why the piece on `square` is loose, by counting attackers and defenders. */
function looseness(board: Chess, square: Square): Loose | undefined {
  const piece = board.get(square);
  if (!piece || piece.type === 'k' || piece.type === 'p') return;
  const attackers = board.attackers(square, other(piece.color));
  if (!attackers.length) return;
  const defenders = board.attackers(square, piece.color);
  if (!defenders.length) return { kind: 'undefended' };
  let cheapest: PieceSymbol = 'k';
  for (const from of attackers) {
    const type = board.get(from)?.type;
    if (type && pieceValues[type] < pieceValues[cheapest]) cheapest = type;
  }
  if (pieceValues[cheapest] < pieceValues[piece.type])
    return { kind: 'cheaper', attacker: cheapest };
  if (attackers.length > defenders.length)
    return {
      kind: 'outnumbered',
      attackers: attackers.length,
      defenders: defenders.length,
    };
  return undefined;
}

/** Whether the opponent's line captures the piece standing on `square`. */
function isTaken(after: string, line: readonly string[], square: Square) {
  const board = new Chess(after);
  const them = board.turn();
  for (const uci of line.slice(0, REPLY_PLIES)) {
    const move = tryUci(board, uci);
    if (!move || (move.color !== them && move.from === square)) return false;
    if (move.color === them && move.to === square && move.captured) return true;
  }
  return false;
}

const times = (n: number) =>
  n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;

function loosePiece(
  before: string,
  played: { from: Square; to: Square },
  after: string,
  line: readonly string[],
  san: string,
): string | undefined {
  if (net(after, line) < LOSS) return;
  const old = new Chess(before);
  const board = new Chess(after);
  const learner = old.turn();
  let found:
    | { square: Square; type: PieceSymbol; why: Loose; rank: number }
    | undefined;
  for (const piece of board.board().flat()) {
    if (piece?.color !== learner) continue;
    const { square, type } = piece;
    const why = looseness(board, square);
    if (!why || !isTaken(after, line, square)) continue;
    // Already loose before the move: the move didn't cause it.
    if (looseness(old, square === played.to ? played.from : square)) continue;
    // The most valuable piece; among equals, the furthest up the board.
    const rank =
      pieceValues[type] * 64 +
      (Number(square[1]) - 1) * 8 +
      square.charCodeAt(0) -
      97;
    if (!found || rank > found.rank) found = { square, type, why, rank };
  }
  if (!found) return;
  const { square, why } = found;
  const piece = pieceNames[found.type];
  if (why.kind === 'cheaper')
    return `Your ${piece} on ${square} can be taken by a ${pieceNames[why.attacker]}, so ${san} wins it.`;
  if (why.kind === 'outnumbered')
    return `Your ${piece} on ${square} is attacked ${times(why.attackers)} and defended ${times(why.defenders)}, so ${san} wins it.`;
  if (square === played.to)
    return `Your ${piece} on ${square} has no defender there, so ${san} takes it.`;
  const guards = old.attackers(square, learner);
  const mover = old.get(played.from);
  if (guards.length === 1 && guards[0] === played.from && mover)
    return `Moving your ${pieceNames[mover.type]} left your ${piece} on ${square} undefended, so ${san} takes it.`;
  return `Your ${piece} on ${square} is undefended, so ${san} takes it.`;
}

/** Why you missed what your move allowed, from the stored analysis. Only for
 * the layers whose threats and refutation were searched to full depth. */
export function mistakeCause(
  before: string,
  uci: string,
  layer: string | null | undefined,
  facts: CauseFacts | null | undefined,
): MistakeCause | null {
  if (layer !== 'theirThreat' && layer !== 'theirReply') return null;
  const refutation = facts?.refutation;
  if (!refutation?.line?.length) return null;
  const board = new Chess(before);
  const played = tryUci(board, uci);
  if (!played) return null;
  const after = board.fen();
  const line: string[] = [];
  let san = '';
  for (const reply of refutation.line) {
    const move = tryUci(board, reply);
    if (!move) break;
    san ||= move.san;
    line.push(reply);
  }
  const first = line[0];
  if (!first) return null;
  const mate = refutation.mate;
  const theyMate =
    mate && mate > 0 !== (played.color === 'w') ? Math.abs(mate) : 0;
  const causes: [CauseKind, () => string | undefined][] = [
    [
      'missedThreat',
      () =>
        missedThreat(
          before,
          facts?.threats ?? [],
          after,
          line,
          { uci: first, san },
          theyMate > 0,
        ),
    ],
    [
      'backRank',
      () => (theyMate ? backRank(after, line, san, theyMate) : undefined),
    ],
    ['loosePiece', () => loosePiece(before, played, after, line, san)],
  ];
  for (const [cause_kind, text] of causes) {
    const cause_text = text();
    if (cause_text && cause_text.length <= MAX_TEXT)
      return { cause_kind, cause_text, reply_uci: first, reply_san: san };
  }
  return null;
}

/** The principle a mistake shows: from its cause first, then its layer. */
export function mistakePrinciple(
  layer: string | null | undefined,
  cause: CauseKind | undefined,
): Principle | null {
  if (cause === 'missedThreat') return 'blunderCheck';
  if (cause === 'backRank') return 'backRank';
  if (cause === 'loosePiece') return 'loosePieces';
  switch (layer) {
    case 'theirThreat':
      return 'blunderCheck';
    case 'theirReply':
      return 'checkReplies';
    case 'ownTactic':
      return 'forcingFirst';
    case 'calculation':
      return 'checkTheEnd';
    default:
      return null;
  }
}
