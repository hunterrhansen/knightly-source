/** The FSRS-6 spaced-repetition scheduler as the backend ran it: py-fsrs 6.3 with
 * its default weights, 90% target recall and no same-day learning steps. */
export type Rating = 'again' | 'hard' | 'good' | 'easy';
export type Memory = {
  stability: number;
  difficulty: number;
  /** ISO time of the last scheduled review. */
  reviewedAt: string;
};

// biome-ignore format: the published weights, w0 to w20
const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
  1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
] as const;
const RETENTION = 0.9;
const DECAY = -W[20];
const FACTOR = 0.9 ** (1 / DECAY) - 1;
const MAX_DAYS = 36500;
const DAY_MS = 86_400_000;
const GRADE = { again: 1, hard: 2, good: 3, easy: 4 } as const;

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);
const firstStability = (rating: Rating) =>
  ({ again: W[0], hard: W[1], good: W[2], easy: W[3] })[rating];
const firstDifficulty = (rating: Rating) =>
  W[4] - Math.exp(W[5] * (GRADE[rating] - 1)) + 1;

function nextDifficulty(difficulty: number, rating: Rating) {
  const change = -W[6] * (GRADE[rating] - 3);
  const moved = difficulty + ((10 - difficulty) * change) / 9;
  return clamp(W[7] * firstDifficulty('easy') + (1 - W[7]) * moved, 1, 10);
}

function nextStability(
  { stability, difficulty }: Memory,
  rating: Rating,
  days: number,
) {
  if (days < 1) {
    const growth =
      Math.exp(W[17] * (GRADE[rating] - 3 + W[18])) * stability ** -W[19];
    return stability * (rating === 'again' ? growth : Math.max(growth, 1));
  }
  const recall = (1 + (FACTOR * days) / stability) ** DECAY;
  if (rating === 'again')
    return Math.min(
      W[11] *
        difficulty ** -W[12] *
        ((stability + 1) ** W[13] - 1) *
        Math.exp((1 - recall) * W[14]),
      stability / Math.exp(W[17] * W[18]),
    );
  return (
    stability *
    (1 +
      Math.exp(W[8]) *
        (11 - difficulty) *
        stability ** -W[9] *
        (Math.exp((1 - recall) * W[10]) - 1) *
        (rating === 'hard' ? W[15] : 1) *
        (rating === 'easy' ? W[16] : 1))
  );
}

/** The chance of remembering a move now, which falls as days pass. */
export const recall = ({ stability, reviewedAt }: Memory, now: Date) =>
  (1 +
    (FACTOR *
      Math.max(
        0,
        Math.floor((now.getTime() - Date.parse(reviewedAt)) / DAY_MS),
      )) /
      stability) **
  DECAY;

/** Spreads longer intervals a little, so moves learned together drift apart. */
function fuzz(days: number, random: () => number) {
  if (days < 2.5) return days;
  const spread =
    1 +
    0.15 * clamp(days - 2.5, 0, 4.5) +
    0.1 * clamp(days - 7, 0, 13) +
    0.05 * Math.max(days - 20, 0);
  const low = Math.max(2, Math.round(days - spread));
  const high = Math.min(MAX_DAYS, Math.round(days + spread));
  return Math.min(Math.round(random() * (high - low + 1) + low), MAX_DAYS);
}

/** The memory after an answer, and how many days until the next review.
 * Pass null as `random` for the exact interval, without spreading. */
export function schedule(
  memory: Memory | undefined,
  rating: Rating,
  now: Date,
  random: (() => number) | null = Math.random,
): { memory: Memory; days: number } {
  const elapsed = memory
    ? Math.floor((now.getTime() - Date.parse(memory.reviewedAt)) / DAY_MS)
    : 0;
  const stability = Math.max(
    memory ? nextStability(memory, rating, elapsed) : firstStability(rating),
    0.001,
  );
  const difficulty = memory
    ? nextDifficulty(memory.difficulty, rating)
    : clamp(firstDifficulty(rating), 1, 10);
  const days = clamp(
    Math.round((stability / FACTOR) * (RETENTION ** (1 / DECAY) - 1)),
    1,
    MAX_DAYS,
  );
  return {
    memory: { stability, difficulty, reviewedAt: now.toISOString() },
    days: random ? fuzz(days, random) : days,
  };
}
