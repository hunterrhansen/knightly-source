/** Points for practice answers (docs/specs/2026-10-14-answer-feedback-design.md,
 * "Points"): earned, predictable and never taken away. Each saved answer
 * keeps its own; `saved-points.ts` adds them up. */

/** How an answer was reached. */
export type AnswerOutcome =
  /** Correct on the first try, without a hint or the solution. */
  | 'clean'
  /** Correct with a hint or on a second go. */
  | 'helped'
  /** Missed, or the solution was shown. */
  | 'none';

/** A Lichess puzzle, a mistake from your games, or a question about a position
 * from them ("What do they threaten?", "Your move"). */
export type PointsKind = 'puzzle' | 'mistake' | 'question';
/** How hard a puzzle is for your level. */
export type PuzzleDifficulty = 'standard' | 'hard' | 'extra';

export type ScoredAnswer = Readonly<{
  kind: PointsKind;
  outcome: AnswerOutcome;
  /** First tries in a row just before this answer. */
  run?: number;
  /** A puzzle's; standard when unknown. */
  difficulty?: PuzzleDifficulty;
  /** Time spent on a puzzle; only puzzles pay for speed. */
  seconds?: number;
}>;
export type Points = Readonly<{
  outcome: AnswerOutcome;
  base: number;
  streak: number;
  speed: number;
}>;

/** Points one answer earned, and the moment they show. */
export type PointsAward = Readonly<{
  /** Changes for every award, so each one animates once. */
  id: string;
  base: number;
  /** The streak and speed bonuses together. */
  bonus: number;
  /** The 5th or 10th first try in a row, which sounds brighter. */
  milestone?: boolean;
  /** The square the solving move landed on, where the shard takes off. */
  square?: string;
}>;

const PUZZLE = { standard: 60, hard: 75, extra: 90 } as const;
const MISTAKE = 75;
const QUESTION = 30;
const HELPED = 20;
const STREAK_STEP = 5;
const STREAK_MAX = 50;
/** Seconds a puzzle must be solved under, and what that pays. */
const SPEED = [
  [10, 15],
  [20, 10],
  [30, 5],
] as const;
/** Paid once a day, for a lesson of only first tries. */
export const PERFECT_BONUS = 50;

export function pointsFor({
  kind,
  outcome,
  run = 0,
  difficulty = 'standard',
  seconds = Number.POSITIVE_INFINITY,
}: ScoredAnswer): Points {
  if (outcome !== 'clean')
    return {
      outcome,
      base: outcome === 'helped' ? HELPED : 0,
      streak: 0,
      speed: 0,
    };
  return {
    outcome,
    base:
      kind === 'puzzle'
        ? PUZZLE[difficulty]
        : kind === 'mistake'
          ? MISTAKE
          : QUESTION,
    streak: Math.min(run * STREAK_STEP, STREAK_MAX),
    speed:
      kind === 'puzzle'
        ? (SPEED.find(([limit]) => seconds < limit)?.[1] ?? 0)
        : 0,
  };
}
export const totalOf = ({ base, streak, speed }: Points) =>
  base + streak + speed;

/** Practice's usual puzzles sit about 240 below your level, so those are
 * standard; ones near or above your level are extra hard. */
export function difficultyFor(rating: number, level: number): PuzzleDifficulty {
  return rating < level - 175
    ? 'standard'
    : rating < level - 50
      ? 'hard'
      : 'extra';
}

/** The square a UCI move lands on ("e2e4" → "e4"); none for a shown answer. */
export function landingSquare(uci: string | undefined) {
  return uci && /^[a-h][1-8][a-h][1-8]/.test(uci) ? uci.slice(2, 4) : undefined;
}

/** What a session's points were made of, for the results beat. */
export type PointsSummary = Readonly<{
  firstTries: number;
  /** What those first tries earned before bonuses. */
  firstTryPoints: number;
  helped: number;
  helpedPoints: number;
  streak: number;
  speed: number;
  perfect: number;
  total: number;
}>;

/** The results beat's breakdown rows, leaving out empty ones. */
export function breakdownRows(summary: PointsSummary) {
  return [
    {
      label: `${summary.firstTries} ${summary.firstTries === 1 ? 'first try' : 'first tries'}`,
      value: summary.firstTryPoints,
    },
    { label: `${summary.helped} with help`, value: summary.helpedPoints },
    { label: 'Streak bonus', value: summary.streak },
    { label: 'Speed bonus', value: summary.speed },
    { label: 'Perfect lesson', value: summary.perfect },
  ].flatMap(({ label, value }) =>
    value ? [{ label, value: `+${value}` }] : [],
  );
}

/** A session's points, one award per position, so a re-judged answer replaces
 * its award rather than adding a second one. */
export class PointsLedger {
  private awards = new Map<string, Points>();
  private sequence = 0;
  /** Records `positionId`'s points; returns the award to show, or undefined
   * when nothing changed (nothing earned, or the same award again). */
  record(
    positionId: string,
    earned: Points,
    square?: string,
  ): PointsAward | undefined {
    const value = totalOf(earned);
    const before = this.awards.get(positionId);
    this.awards.set(positionId, earned);
    if (!value || (before && totalOf(before) === value)) return undefined;
    this.sequence += 1;
    const milestone =
      earned.streak === 4 * STREAK_STEP || earned.streak === 9 * STREAK_STEP;
    return {
      id: `${positionId}:${this.sequence}`,
      base: earned.base,
      bonus: earned.streak + earned.speed,
      ...(milestone ? { milestone } : {}),
      ...(square ? { square } : {}),
    };
  }
  /** Points earned during the session (the perfect bonus is paid at the end). */
  get total() {
    let sum = 0;
    for (const award of this.awards.values()) sum += totalOf(award);
    return sum;
  }
  /** `perfect`: this session finished the day's perfect lesson. */
  summary(perfect = false): PointsSummary {
    const awards = [...this.awards.values()];
    const of = (outcome: AnswerOutcome) =>
      awards.filter((award) => award.outcome === outcome);
    const sum = (list: Points[], key: 'base' | 'streak' | 'speed') =>
      list.reduce((total, award) => total + award[key], 0);
    // A later visit answered nothing, so it has no points to show.
    const bonus = perfect && awards.length ? PERFECT_BONUS : 0;
    return {
      firstTries: of('clean').length,
      firstTryPoints: sum(of('clean'), 'base'),
      helped: of('helped').length,
      helpedPoints: sum(of('helped'), 'base'),
      streak: sum(awards, 'streak'),
      speed: sum(awards, 'speed'),
      perfect: bonus,
      total: this.total + bonus,
    };
  }
}
