import { router } from 'expo-router';
import type { GameDetail } from './api/review-contract';
import type { SessionScope } from './auth/session-scope';

/** What the analysis board opens on: an answered puzzle or a game. */
export type AnalysisStart = {
  /** Names the puzzle or game: opening it again finds your side lines. */
  key: string;
  /** The position before the first main-line move; none for the usual start. */
  startFen?: string | null;
  /** The main line: a game's moves or a puzzle's solution. */
  san: readonly string[];
  /** The main-line position to open at, in moves played. */
  ply: number;
  /** The side at the bottom. */
  color: 'white' | 'black';
  /** The game, for its players and its moves' grades. */
  game?: GameDetail;
  /** The game's review finds still to answer, whose answers stay hidden. */
  finds?: {
    unsolved: () => readonly number[];
    /** Its answer was seen, so it counts as helped; false while it cannot. */
    seen: (ply: number) => boolean;
  };
};

// In memory and per account, so one account never opens another's position.
const starts = new WeakMap<SessionScope, AnalysisStart>();

/** Opens the analysis board over the current screen, which stays as it was. */
export function openAnalysis(scope: SessionScope, start: AnalysisStart) {
  starts.set(scope, start);
  // Unlike push, a double tap opens it once.
  router.navigate('/analysis');
}
export const analysisStart = (scope: SessionScope) => starts.get(scope);
