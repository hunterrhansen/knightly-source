import { tacticOf } from '../chess/move-tactics';
import { winPct } from '../chess/win-pct';
import type { SavedGame, SavedMove } from './saved-game-types';

/** What Progress counts in one game, worked out once and kept beside it. The
 * rules are the retained backend's (game_facts.py, skill_shape.py,
 * time_management.py). */

/** Tactics by Lichess's names, in the order Progress lists them. */
export const tactics = [
  'hangingPiece',
  'fork',
  'pin',
  'skewer',
  'discoveredAttack',
  'backRankMate',
  'mate',
  'promotion',
  'enPassant',
  'advancedPawn',
  'trappedPiece',
  'smotheredMate',
];
export const phases = ['opening', 'middlegame', 'endgame'] as const;
const slipped = ['mistake', 'miss', 'blunder'];
const sound = ['brilliant', 'great', 'best', 'excellent', 'good'];

const BLUNDER_DROP = 20;
const MISTAKE_DROP = 10;
/** A chance: the best move beats the next by this much win chance. */
const CHANCE_GAP = 10;
/** Chances worth this many centipawns had their tactic named already. */
const NAMED_CP = 200;
const EDGE_CP = 1000;
const EDGE_PLY = 20;

const CLOCK = 600;
const LOW_CLOCK = 30;
const AMPLE_CLOCK = 120;
const FAST = [0.2, 2] as const;
const LONG = 30;
const EXAMPLES = 3;

type Timed = {
  decisions: number;
  hits: number;
  /** The first few hits: ply, move, seconds spent, clock before it. */
  examples: [ply: number, san: string, seconds: number, clock: number][];
};
export type GameStats = {
  rating: number | null;
  /** From the engine only: other sites' numbers run on another scale. */
  accuracy: number | null;
  /** Your evaluation after move 10, in centipawns. */
  edge: number | null;
  /** The opponent's blunders you answered well, of how many. */
  punished: [well: number, all: number];
  /** The accuracy of your moves in each phase, summed, and how many. */
  phases: Partial<Record<string, [sum: number, moves: number]>>;
  /** Layers of moves a later look no longer calls mistakes, by ply. */
  layers: Record<number, string>;
  /** Tactics you played, and lines you started with a capture or check that
   * held and that failed. */
  tactics: number;
  forcing: [held: number, failed: number];
  /** Captures of yours that were the engine's best move. */
  captures: number[];
  /** Clock use, in Chess.com 10+0 games. */
  clock: {
    version: string;
    moves: number;
    low: Timed;
    fast: Timed;
    long: Timed;
    /** Whether you lost on time; null when how it ended is not known. */
    timeout: boolean | null;
  } | null;
};

const lost = (move: SavedMove) =>
  (move.win_pct_before ?? 0) - (move.win_pct_after ?? move.win_pct_before ?? 0);

/** Whether you played a move that stood out and carries a tactic. */
function playedTactic(move: SavedMove, fens: () => string[]): boolean {
  const { best_uci, eval_before, eval_second, chance_motif } = move;
  if (
    !best_uci ||
    move.uci !== best_uci ||
    eval_before === undefined ||
    eval_second === undefined
  )
    return false;
  const sign = move.color === 'white' ? 1 : -1;
  if (winPct(sign * eval_before) - winPct(sign * eval_second) < CHANCE_GAP)
    return false;
  if (chance_motif && tactics.includes(chance_motif)) return true;
  if (chance_motif && sign * (eval_before - eval_second) >= NAMED_CP)
    return false;
  const fen = fens()[move.ply - 1];
  return !!fen && !!tacticOf(fen, best_uci);
}

/** A capture or check that does not just take back. */
const isForcing = (move: SavedMove, previous: SavedMove | undefined) =>
  /[x+#]/.test(move.san) &&
  !(
    previous?.san.includes('x') &&
    previous.uci.slice(2, 4) === move.uci.slice(2, 4)
  );

const ends =
  /checkmate|resignation|repetition|stalemate|insufficient|50-move|on time|timeout/i;

function clockStats(game: SavedGame, moves: SavedMove[]): GameStats['clock'] {
  const { analysis, termination = '', user_outcome = '' } = game;
  if (
    !analysis ||
    game.source !== 'chesscom' ||
    !['600', '600+0'].includes(game.time_control ?? '') ||
    (game.variant ?? 'standard') !== 'standard'
  )
    return null;
  const timed = (): Timed => ({ decisions: 0, hits: 0, examples: [] });
  const [low, fast, long] = [timed(), timed(), timed()];
  const count = (
    group: Timed,
    hit: boolean,
    example: Timed['examples'][number],
  ) => {
    group.decisions++;
    if (hit && ++group.hits <= EXAMPLES) group.examples.push(example);
  };
  // A game from a set position has no known clock to start from.
  const start = game.start_fen ? undefined : CLOCK;
  for (const [index, move] of moves.entries()) {
    const before = index < 2 ? start : moves[index - 2]?.clock_left;
    const after = move.clock_left;
    if (
      !move.is_user ||
      before === undefined ||
      after === undefined ||
      after < 0 ||
      after > before ||
      move.win_pct_before === undefined ||
      move.win_pct_after === undefined
    )
      continue;
    const spent = Math.round((before - after) * 100) / 100;
    const example: Timed['examples'][number] = [
      move.ply,
      move.san,
      spent,
      Math.round(before * 100) / 100,
    ];
    count(low, before < LOW_CLOCK, example);
    // The engine has no second choice when only one move is legal.
    const free = move.phase !== 'opening' && move.eval_second !== undefined;
    if (!free || before < AMPLE_CLOCK) continue;
    const wrong = lost(move) >= MISTAKE_DROP;
    if (spent > FAST[0] && spent <= FAST[1]) count(fast, wrong, example);
    if (spent >= LONG) count(long, wrong, example);
  }
  const known =
    ['win', 'loss', 'draw'].includes(user_outcome) &&
    ends.test(termination) &&
    !/abandon/i.test(termination);
  return {
    version: `${analysis.engine} / ${analysis.nodes ?? 'None'} nodes / depth ${analysis.depth ?? 'None'}`,
    moves: moves.filter((move) => move.is_user).length,
    low,
    fast,
    long,
    timeout: known
      ? user_outcome === 'loss' && /on time|timeout/i.test(termination)
      : null,
  };
}

export function gameStats(
  game: SavedGame,
  positions: () => string[],
): GameStats {
  const moves = game.moves ?? [];
  let known: string[] | undefined;
  const fens = () => {
    known ??= positions();
    return known;
  };
  const stats: GameStats = {
    rating: game.user_rating ?? null,
    accuracy: game.analysis?.user_accuracy ?? null,
    edge: null,
    punished: [0, 0],
    phases: {},
    layers: {},
    tactics: 0,
    forcing: [0, 0],
    captures: [],
    clock: clockStats(game, moves),
  };
  const tenth = moves[EDGE_PLY - 1]?.eval_after;
  if (tenth !== undefined)
    stats.edge = Math.max(
      -EDGE_CP,
      Math.min(EDGE_CP, game.user_color === 'white' ? tenth : -tenth),
    );
  for (const [index, move] of moves.entries()) {
    if (!move.is_user) {
      const reply = moves[index + 1];
      if (!reply?.is_user || lost(move) < BLUNDER_DROP) continue;
      stats.punished[1]++;
      if (sound.includes(reply.classification ?? '')) stats.punished[0]++;
      continue;
    }
    if (move.phase && move.accuracy !== undefined) {
      const [sum, count] = stats.phases[move.phase] ?? [0, 0];
      stats.phases[move.phase] = [sum + move.accuracy, count + 1];
    }
    const mistake = slipped.includes(move.classification ?? '');
    if (move.layer && !mistake) stats.layers[move.ply] = move.layer;
    if (isForcing(move, moves[index - 1])) {
      if (!mistake) stats.forcing[0]++;
      else if (move.layer === 'calculation') stats.forcing[1]++;
    }
    if (move.uci === move.best_uci && move.san.includes('x'))
      stats.captures.push(move.ply);
    if (playedTactic(move, fens)) stats.tactics++;
  }
  return stats;
}
