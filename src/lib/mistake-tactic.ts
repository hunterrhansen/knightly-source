import { Chess } from 'chess.js';
import { pieceValues, tryUci } from '../chess/line-captures';
import { tacticOf, winningTactic } from '../chess/move-tactics';
import type { TacticSide } from '../chess/tactics';
import type { SavedMove } from './saved-game-types';

type MistakeTactic = { pattern: string; side?: TacticSide };

/** What has to be at stake for a move to be about a tactic, in centipawns. */
const TACTIC_CP = 200;
const split = (line?: string | null) => line?.split(' ').filter(Boolean) ?? [];
/** A forced mate too long for its line is still a mate. */
const orMate = (tactic: string | undefined, isMate: boolean) =>
  isMate && !/mate/i.test(tactic ?? '') ? 'mate' : tactic;

/** What one of your mistakes came down to, from the lines saved with it, so
 * games analyzed long ago are named by today's rules. `fen` is the position
 * it was played from. */
export function mistakeTactic(move: SavedMove, fen: string): MistakeTactic {
  const sign = move.color === 'white' ? 1 : -1;
  const isMiss = move.classification === 'miss';
  const best = split(move.best_line);
  const saved = move.cause_facts?.refutation?.line ?? [];
  const reply = move.reply_line ? split(move.reply_line) : saved;
  const { eval_before = 0, eval_after = eval_before, eval_second } = move;
  const isMated = sign * (move.mate_after ?? 0) < 0;

  const isOnly =
    eval_second !== undefined &&
    sign * (eval_before - eval_second) >= TACTIC_CP;
  // Unless a chance was handed to you, only the solution's first move counts:
  // a tactic later in its line is not what the position asks for.
  if (isOnly && best[0] && (isMiss || tacticOf(fen, best[0]))) {
    const isMate = sign * (move.mate_before ?? 0) > 0;
    const pattern = orMate(winningTactic(fen, best), isMate);
    if (pattern) return { pattern, side: 'missed' };
  }
  // Analyzed before lines were kept: only the name given then is left.
  if (!(isMiss ? best : reply).length && move.pattern)
    return { pattern: move.pattern, side: isMiss ? 'missed' : 'allowed' };
  if (isMiss && !isMated) return { pattern: isOnly ? 'other' : 'positional' };

  if (!isMated && sign * (eval_before - eval_after) < TACTIC_CP)
    return { pattern: 'positional' };
  const board = new Chess(fen);
  const played = tryUci(board, move.uci);
  // What your move took first is not theirs to win.
  const given = played?.captured ? pieceValues[played.captured] : 0;
  const pattern = orMate(winningTactic(board.fen(), reply, given), isMated);
  return pattern ? { pattern, side: 'allowed' } : { pattern: 'other' };
}
