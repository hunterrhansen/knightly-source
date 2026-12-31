import { Chess } from 'chess.js';
import { pieceValues } from '../chess/line-captures';
import { ideasOf } from '../chess/move-ideas';
import { tacticOf } from '../chess/move-tactics';
import { specialMove } from '../chess/special-moves';
import { winPct } from '../chess/win-pct';
import type { SavedGame, SavedMove } from './saved-games';

/** Grades a game's moves from the engine's evaluations, by the retained
 * backend's rules (analyze.py, patterns.py). */

/** One position as searched, from White's side; `cp` holds a mate in N as
 * 10000 - N. */
export type Evaluation = {
  cp: number;
  mate?: number;
  /** The second-best move's evaluation, when there is another move. */
  second?: number;
  line: string[];
};
export type GradedMove = SavedMove & {
  classification: string;
  cp_loss: number;
  accuracy: number;
  phase: string;
  time_spent?: number;
};

/** The longest engine line kept for a position. */
const LINE_PLIES = 12;
const drops = [
  [20, 'blunder'],
  [10, 'mistake'],
  [5, 'inaccuracy'],
  [2, 'good'],
] as const;
const MISS_DROP = 10;
const MISS_EDGE = 60;
const MISS_RETURN = 5;
/** What has to be at stake for a move to be about a tactic, in centipawns. */
const TACTIC_CP = 200;
const IDEA_CP = 50;
const MATE_BAR = 9800;
/** Win chance follows the mover's rating: weaker players convert less. */
const SLOPES = { low: [550, 0.00217], high: [2450, 0.00368208] } as const;

const clamp = (cp: number) => Math.max(-1000, Math.min(1000, cp));
const round = (value: number, digits: number) =>
  Math.round(value * 10 ** digits) / 10 ** digits;

function slope(rating = 1500) {
  const [[r0, k0], [r1, k1]] = [SLOPES.low, SLOPES.high];
  return (
    k0 + ((k1 - k0) * (Math.max(r0, Math.min(r1, rating)) - r0)) / (r1 - r0)
  );
}
const chance = (cp: number, k: number) => 100 / (1 + Math.exp(-k * clamp(cp)));
const accuracyOf = (before: number, after: number) =>
  Math.max(
    0,
    Math.min(
      100,
      103.1668 * Math.exp(-0.04354 * Math.max(0, before - after)) - 3.1669,
    ),
  );

function phaseOf(fen: string) {
  const material = { w: 0, b: 0 };
  for (const piece of fen.split(' ')[0] ?? '') {
    const type = piece.toLowerCase();
    if (type === 'n' || type === 'b' || type === 'r' || type === 'q')
      material[piece === type ? 'b' : 'w'] += pieceValues[type];
  }
  if (material.w <= 13 && material.b <= 13) return 'endgame';
  return Number(fen.split(' ')[5]) <= 10 ? 'opening' : 'middlegame';
}
/** `600+5` as seconds; daily and unknown controls have no clock. */
function clockOf(control: string | undefined) {
  const [, base, increment] = /^(\d+)(?:\+(\d+))?$/.exec(control ?? '') ?? [];
  return base
    ? { base: Number(base), increment: Number(increment ?? 0) }
    : undefined;
}

type Graded = { drop: number; missed: boolean; before: number };
/** The label of move `index`, given the ones before it. */
function classify(
  moves: SavedMove[],
  fens: string[],
  index: number,
  rating: number | undefined,
  last: Graded | undefined,
) {
  const move = moves[index] as SavedMove;
  const sign = move.color === 'white' ? 1 : -1;
  const k = slope(rating);
  const cpAfter = sign * (move.eval_after ?? 0);
  const before = chance(sign * (move.eval_before ?? 0), k);
  const after = chance(cpAfter, k);
  const drop = before - after;
  const isBest = move.uci === move.best_uci;
  const result = (classification: string) => ({
    before,
    after,
    classification,
  });
  if (isBest || drop < 1) {
    const to = move.uci.slice(2, 4);
    let tookOn: string | undefined;
    for (let i = index - 1; i >= 0; i--)
      if (moves[i]?.uci.slice(2, 4) === to) {
        if (moves[i]?.san.includes('x')) tookOn = to;
        break;
      }
    const cpSecond =
      move.eval_second === undefined ? undefined : sign * move.eval_second;
    const special = specialMove({
      fen: fens[index] ?? '',
      uci: move.uci,
      isBest,
      winBefore: before,
      winSecond: cpSecond === undefined ? undefined : chance(cpSecond, k),
      cpAfter,
      cpSecond,
      rating,
      tookOn,
      justTook:
        moves[index - 1]?.uci.slice(2, 4) === tookOn ? tookOn : undefined,
    });
    if (special) return result(special);
  }
  if (isBest) return result('best');
  // Their mistake gave you a clear edge, and you gave it straight back.
  if (
    last &&
    last.drop >= MISS_DROP &&
    !last.missed &&
    before >= MISS_EDGE &&
    after <= chance(sign * last.before, k) + MISS_RETURN &&
    drop >= MISS_RETURN
  )
    return result('miss');
  return result(drops.find(([least]) => drop >= least)?.[1] ?? 'excellent');
}

/** Whether something concrete was at stake, before anything is named. */
function atStake(move: SavedMove) {
  if (move.mate_after !== undefined) return true;
  const sign = move.color === 'white' ? 1 : -1;
  const other =
    move.classification === 'miss' ? move.eval_second : move.eval_after;
  return (
    move.eval_before !== undefined &&
    other !== undefined &&
    sign * (move.eval_before - other) >= TACTIC_CP
  );
}
/** What one of your mistakes came down to: for a miss, the tactic you had;
 * otherwise the one your move allowed. Pending when a single move does not
 * show it. */
export function patternOf(move: SavedMove, fen: string, reply?: string) {
  if (!atStake(move)) return 'positional';
  if (move.classification === 'miss')
    return (move.best_uci && tacticOf(fen, move.best_uci)) || 'pending';
  const board = new Chess(fen);
  board.move(move.san);
  const found = reply && tacticOf(board.fen(), reply);
  if (found) return found;
  const sign = move.color === 'white' ? 1 : -1;
  return sign * (move.mate_after ?? 0) < 0 ? 'mate' : 'pending';
}

/** The tactic or idea the engine's move carried when it clearly stood out, and
 * whether you found it. */
export function chanceOf(
  move: SavedMove,
  fen: string,
): Pick<SavedMove, 'chance_motif' | 'chance_found'> {
  const none = { chance_motif: 'other' };
  const { best_uci, eval_before, eval_second } = move;
  if (!best_uci || eval_before === undefined || eval_second === undefined)
    return none;
  const sign = move.color === 'white' ? 1 : -1;
  const [best, second] = [sign * eval_before, sign * eval_second];
  const gap = best - second;
  if (gap < IDEA_CP) return none;
  const tactic = tacticOf(fen, best_uci);
  if (tactic) {
    const only =
      best > MATE_BAR
        ? second <= MATE_BAR
        : winPct(best) - winPct(second) >= MISS_DROP;
    return only && gap >= TACTIC_CP
      ? { chance_motif: tactic, chance_found: move.uci === best_uci }
      : none;
  }
  const wanted = ideasOf(fen, best_uci);
  if (!wanted[0]) return none;
  const played = ideasOf(fen, move.uci);
  return {
    chance_motif: wanted[0],
    chance_found: wanted.some((idea) => played.includes(idea)),
  };
}

/** Whether the decision began with under a tenth of the time, or 30 seconds. */
export function inTimeTrouble(game: SavedGame, ply: number, clocks: Clocks) {
  const clock = clockOf(game.time_control);
  const start =
    ply <= 2 ? (game.start_fen ? undefined : clock?.base) : clocks[ply - 3];
  return clock && start !== undefined
    ? start < Math.max(clock.base / 10, 30)
    : undefined;
}

/** Seconds left after each move, where the game says. */
export type Clocks = (number | undefined)[];

/** Every move of a game with its evaluations and label. `fens` and
 * `evaluations` hold one more position than there are moves. `pause` runs
 * between moves, so a phone stays responsive. */
export async function gradeMoves(
  game: SavedGame,
  sans: string[],
  fens: string[],
  evaluations: Evaluation[],
  clocks: Clocks,
  pause: () => Promise<void>,
): Promise<GradedMove[]> {
  const clock = clockOf(game.time_control);
  const left: Record<string, number | undefined> = {
    white: clock?.base,
    black: clock?.base,
  };
  const moves: GradedMove[] = [];
  let last: Graded | undefined;
  for (const [index, san] of sans.entries()) {
    await pause();
    const fen = fens[index] ?? '';
    const [before, after] = [evaluations[index], evaluations[index + 1]];
    if (!before || !after) break;
    const played = new Chess(fen).move(san);
    const color = played.color === 'w' ? 'white' : 'black';
    const sign = color === 'white' ? 1 : -1;
    const best_uci = before.line[0];
    const clock_left = clocks[index];
    const spent =
      clock?.base && clock_left !== undefined && left[color] !== undefined
        ? left[color] - clock_left + clock.increment
        : -1;
    left[color] = clock_left;
    const move: GradedMove = {
      ply: index + 1,
      move_number: Number(fen.split(' ')[5]),
      color,
      ...(game.user_color && { is_user: color === game.user_color }),
      phase: phaseOf(fen),
      san,
      uci: played.lan,
      ...(best_uci && {
        best_uci,
        best_san: new Chess(fen).move(best_uci).san,
        best_line: before.line.slice(0, LINE_PLIES).join(' '),
      }),
      ...(after.line.length && {
        reply_line: after.line.slice(0, LINE_PLIES).join(' '),
      }),
      eval_before: before.cp,
      eval_after: after.cp,
      eval_second: before.second,
      mate_before: before.mate,
      mate_after: after.mate,
      cp_loss: Math.max(0, sign * (clamp(before.cp) - clamp(after.cp))),
      accuracy: round(
        accuracyOf(winPct(sign * before.cp), winPct(sign * after.cp)),
        2,
      ),
      clock_left,
      ...(spent >= 0 && { time_spent: round(spent, 2) }),
      classification: '',
    };
    moves.push(move);
    const rating = color === 'white' ? game.white_elo : game.black_elo;
    const grade = classify(moves, fens, index, rating, last);
    move.classification = grade.classification;
    move.win_pct_before = round(grade.before, 2);
    move.win_pct_after = round(grade.after, 2);
    last = {
      drop: grade.before - grade.after,
      missed: grade.classification === 'miss',
      before: before.cp,
    };
  }
  return moves;
}

/** Each side's totals; empty when nobody knows which side was yours. */
export function summarize(moves: GradedMove[]) {
  if (!moves.length || moves[0]?.is_user === undefined) return {};
  const mine = moves.filter((move) => move.is_user);
  const theirs = moves.filter((move) => !move.is_user);
  const mean = (list: GradedMove[], of: 'cp_loss' | 'accuracy') =>
    list.length
      ? round(list.reduce((sum, move) => sum + move[of], 0) / list.length, 1)
      : undefined;
  const count = (list: GradedMove[], label: string) =>
    list.filter((move) => move.classification === label).length;
  return {
    user_acpl: mean(mine, 'cp_loss'),
    opponent_acpl: mean(theirs, 'cp_loss'),
    user_accuracy: mean(mine, 'accuracy'),
    opponent_accuracy: mean(theirs, 'accuracy'),
    user_inaccuracies: count(mine, 'inaccuracy'),
    user_mistakes: count(mine, 'mistake'),
    user_blunders: count(mine, 'blunder'),
    opponent_blunders: count(theirs, 'blunder'),
  };
}
