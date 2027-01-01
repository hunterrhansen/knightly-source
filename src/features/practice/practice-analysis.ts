import type { AnalysisStart } from '../../lib/analysis-start';
import { itemKey, type PracticeState } from './practice-session';

/** What Analyse opens for the item on screen: its position with the solution
 * as the main line. Nothing until it is answered or its solution shown, so
 * the engine can never help with an answer: not after a miss, and not at a
 * card's threat question, whose own move is still to find. */
export function puzzleAnalysis({
  phase,
  exercise,
}: Pick<PracticeState, 'phase' | 'exercise'>): AnalysisStart | undefined {
  const item = exercise?.item;
  if (!item) return undefined;
  const done =
    phase === 'answered' ||
    (phase === 'threat-shown' && item.kind === 'question');
  if (!done) return undefined;
  return {
    key: itemKey(item),
    startFen: item.fen_before,
    san: exercise.line?.san ?? [],
    ply: 0,
    color: item.color,
  };
}
