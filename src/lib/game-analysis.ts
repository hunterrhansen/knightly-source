import { Chess } from 'chess.js';
import { captures, tryUci } from '../chess/line-captures';
import type { CauseFacts } from '../chess/mistake-cause';
import { passedFen } from '../chess/move';
import { tacticInLine, tacticOf, takesLoosePiece } from '../chess/move-tactics';
import { ApiError } from './api/api-error';
import type { SavedRecord } from './api/record-sync';
import type { EngineLine, UciEngine } from './engine/uci';
import {
  type Clocks,
  chanceOf,
  type Evaluation,
  type GradedMove,
  gradeMoves,
  inTimeTrouble,
  patternOf,
  summarize,
} from './game-grading';
import { stamp } from './saved-days';
import type { SavedGame, SavedMove } from './saved-games';

/** Analyzes a game with the device's engine: an evaluation of every position,
 * a label for every move, what went wrong in yours, and threat questions. */

const MATE_CP = 10_000;
/** The opponent's top lines looked at, and how deep, when asking for threats. */
const THREAT_LINES = 5;
const THREAT_DEPTH = 12;
const THREAT_MS = 5000;
/** A line this deep into a reply counts what it wins. */
const REFUTE_PLIES = 6;
const REPLY_PLIES = 3;
const LOSS = 2;
/** Questions with a threat for each one without. */
const CALM_SHARE = 3;
const mistakes = ['mistake', 'miss', 'blunder'];
const sound = ['best', 'excellent', 'good'];

type Threat = {
  uci: string;
  san: string;
  line: string[];
  net: number;
  mate: number | null;
};

/** `throwIfAborted`, which React Native's signals lack. */
export function stopIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError('cancelled', 'Stopped.');
}

/** A score from White's side: centipawns, with a mate in N as 10000 - N. */
function scoreOf(score: EngineLine['score'], fen: string) {
  const white = fen.split(' ')[1] === 'w' ? 1 : -1;
  if (score.type === 'cp') return { cp: white * score.value };
  const cp = score.value > 0 ? MATE_CP - score.value : -MATE_CP - score.value;
  return { cp: white * cp, mate: white * score.value };
}

async function evaluate(
  engine: UciEngine,
  fen: string,
  nodes: number,
  signal: AbortSignal,
): Promise<Evaluation> {
  const board = new Chess(fen);
  if (board.isCheckmate())
    return { cp: board.turn() === 'w' ? -MATE_CP : MATE_CP, line: [] };
  if (board.isStalemate() || board.isInsufficientMaterial())
    return { cp: 0, line: [] };
  const { lines } = await engine.search(
    { fen, multipv: 2, limit: { nodes }, background: true },
    signal,
  );
  const [first, second] = lines;
  if (!first) throw new Error('The engine gave no evaluation.');
  return {
    ...scoreOf(first.score, fen),
    ...(second && { second: scoreOf(second.score, fen).cp }),
    line: [...first.pv],
  };
}

/** What the side to move wins at least a piece for a pawn with, best first.
 * Undefined when the search stopped early: that is never "no threat". */
async function winningReplies(
  engine: UciEngine,
  fen: string,
  signal: AbortSignal,
): Promise<Threat[] | undefined> {
  const board = new Chess(fen);
  if (board.isGameOver()) return;
  const { lines } = await engine.search(
    {
      fen,
      multipv: THREAT_LINES,
      limit: { depth: THREAT_DEPTH, movetime: THREAT_MS },
      background: true,
    },
    signal,
  );
  if (!lines.length || lines.some((line) => line.depth < THREAT_DEPTH)) return;
  return lines.flatMap(({ pv, score }) => {
    const mate = score.type === 'mate' && score.value > 0 ? score.value : null;
    const threat = describe(fen, pv, mate);
    return threat && (mate !== null || threat.net >= LOSS) ? [threat] : [];
  });
}
function describe(
  fen: string,
  pv: readonly string[],
  mate: number | null,
): Threat | undefined {
  const uci = pv[0];
  const move = uci && tryUci(new Chess(fen), uci);
  if (!move) return;
  const { gained } = captures(new Chess(fen), pv, REFUTE_PLIES);
  return {
    uci,
    san: move.san,
    line: pv.slice(0, REFUTE_PLIES),
    net: gained[move.color] - gained[move.color === 'w' ? 'b' : 'w'],
    mate,
  };
}

/** Which habit or skill a mistake came from (the retained layers.py). */
function layerOf(
  move: SavedMove,
  fen: string,
  threats: readonly { uci: string }[],
  reply: { line: readonly string[]; mate?: number | null },
): string {
  const answer = reply.line[0];
  if (move.classification !== 'miss' && answer) {
    const learner = move.color === 'white' ? 'w' : 'b';
    const mate = (learner === 'w' ? 1 : -1) * (reply.mate ?? 0);
    const line = [move.uci, ...reply.line];
    const lost = (plies: number) => {
      const { gained } = captures(new Chess(fen), line, 1 + plies);
      return gained[learner === 'w' ? 'b' : 'w'] - gained[learner];
    };
    const costly = mate < 0 || lost(REFUTE_PLIES) >= LOSS;
    if (costly && threats.some(({ uci }) => uci === answer))
      return 'theirThreat';
    if ((mate < 0 && mate >= -2) || lost(REPLY_PLIES) >= LOSS)
      return 'theirReply';
    if (costly && /[x+#]/.test(move.san)) return 'calculation';
  }
  return move.best_uci && tacticOf(fen, move.best_uci) ? 'ownTactic' : 'other';
}

const inCheck = (fen: string) => new Chess(fen).isCheck();
const splitLine = (line?: string) => line?.split(' ').filter(Boolean) ?? [];

/** Names what went wrong in each mistake of yours, and each clear chance. */
async function explain(
  engine: UciEngine,
  game: SavedGame,
  moves: GradedMove[],
  fens: string[],
  clocks: Clocks,
  signal: AbortSignal,
  pause: () => Promise<void>,
) {
  for (const move of moves) {
    if (!move.is_user) continue;
    await pause();
    const fen = fens[move.ply - 1] ?? '';
    Object.assign(move, chanceOf(move, fen));
    if (!mistakes.includes(move.classification)) continue;
    const reply = splitLine(move.reply_line);
    const missed = move.classification === 'miss';
    const pattern = patternOf(move, fen, reply[0]);
    move.pattern =
      pattern !== 'pending'
        ? pattern
        : ((missed
            ? tacticInLine(fen, splitLine(move.best_line))
            : tacticInLine(fens[move.ply] ?? '', reply)) ?? 'other');
    if (!game.rated) continue;
    move.time_trouble = inTimeTrouble(game, move.ply, clocks);
    let threats: Threat[] | null = null;
    if (!missed && !inCheck(fen)) {
      threats = (await winningReplies(engine, passedFen(fen), signal)) ?? null;
      if (!threats) {
        move.layer = 'unknown';
        continue;
      }
    }
    move.layer = layerOf(move, fen, threats ?? [], {
      line: reply,
      mate: move.mate_after,
    });
    if (missed) continue;
    const facts = {
      threats,
      refutation: reply.length
        ? {
            line: reply.slice(0, REFUTE_PLIES),
            cp: move.mate_after === undefined ? move.eval_after : null,
            mate: move.mate_after ?? null,
          }
        : null,
    };
    move.cause_facts = facts satisfies CauseFacts;
  }
}

/** Threat questions from a rated game (the retained drill.py): threats you
 * overlooked, replies you allowed, a loose piece to take, and quiet positions
 * so that "there is always something" is never a safe guess. */
async function threatCards(
  engine: UciEngine,
  key: string,
  moves: GradedMove[],
  fens: string[],
  signal: AbortSignal,
): Promise<SavedRecord[]> {
  const added_at = stamp(new Date());
  const cards = new Map<number, SavedRecord>();
  const add = (ply: number, kind: string, threats: { uci: string }[]) =>
    cards.set(ply, {
      kind: 'threat_card',
      id: `${key}/${ply}`,
      data: {
        game: key,
        ply,
        kind,
        threats,
        added_at,
        reviews: 0,
        lapses: 0,
        answer_set: 2,
      },
    });
  const mine = moves.filter((move) => move.is_user);
  for (const move of mine) {
    const threats = (move.cause_facts?.threats ?? []) as Threat[];
    if (move.layer === 'theirThreat' && threats.length)
      add(move.ply, 'threat', threats);
    if (move.layer !== 'theirReply') continue;
    const after = fens[move.ply] ?? '';
    const found = await winningReplies(engine, after, signal);
    const mate = move.mate_after ? Math.abs(move.mate_after) : null;
    const first = describe(after, splitLine(move.reply_line), mate);
    const all = [...(found ?? [])];
    if (first && !all.some(({ uci }) => uci === first.uci)) all.push(first);
    if (all.length) add(move.ply, 'allows', all);
  }
  const later = mine.filter((move) => move.phase !== 'opening');
  const loose = later.find(
    ({ ply, best_uci, time_trouble }) =>
      best_uci &&
      !time_trouble &&
      !cards.has(ply) &&
      takesLoosePiece(fens[ply - 1] ?? '', best_uci),
  );
  if (loose?.best_uci) add(loose.ply, 'vision', [{ uci: loose.best_uci }]);
  const wanted = Math.ceil(cards.size / CALM_SHARE);
  const quiet = later
    .filter(
      ({ ply, classification }) =>
        sound.includes(classification) &&
        !cards.has(ply) &&
        !inCheck(fens[ply - 1] ?? ''),
    )
    .slice(0, wanted * CALM_SHARE);
  let calm = 0;
  for (const { ply } of quiet) {
    if (calm >= wanted) break;
    const passed = passedFen(fens[ply - 1] ?? '');
    const found = await winningReplies(engine, passed, signal);
    if (found && !found.length) {
      add(ply, 'calm', []);
      calm++;
    }
  }
  return [...cards.values()];
}

/** A game's analysis as records: the game with every move graded, and its
 * threat questions. Rejects when `signal` aborts, with nothing to save. */
export async function analyzeGame(
  engine: UciEngine,
  key: string,
  game: SavedGame,
  nodes: number,
  clocks: Clocks,
  signal: AbortSignal,
): Promise<SavedRecord[]> {
  const name = await engine.ready();
  const pause = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    stopIfAborted(signal);
  };
  const sans = splitLine(game.moves_san);
  const board = new Chess(game.start_fen);
  const fens = [board.fen()];
  for (const san of sans) {
    board.move(san);
    fens.push(board.fen());
  }
  const evaluations: Evaluation[] = [];
  for (const fen of fens)
    evaluations.push(await evaluate(engine, fen, nodes, signal));
  const moves = await gradeMoves(game, sans, fens, evaluations, clocks, pause);
  await explain(engine, game, moves, fens, clocks, signal, pause);
  const analysis = {
    engine: name,
    nodes,
    analyzed_at: stamp(new Date()),
    ...summarize(moves),
  };
  const cards = game.rated
    ? await threatCards(engine, key, moves, fens, signal)
    : [];
  const analyzed: SavedGame = { ...game, moves, analysis };
  return [{ kind: 'game', id: key, data: analyzed }, ...cards];
}
