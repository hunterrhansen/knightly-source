import type { SavedRecord } from './api/record-sync';
import {
  type PuzzleSites,
  puzzleSitesSchema,
} from './api/site-puzzles-contract';
import { PERFECT_BONUS, pointsFor } from './lesson-points';
import { localDay } from './saved-days';
import { parsed } from './saved-games';

/** Lifetime points and solves, added up from the saved answers. There is no
 * stored total: an answer has one ID on every device, so it counts once. */

type Records = ReadonlyMap<string, SavedRecord>;
/** A missed puzzle solved on a later go. Its own source keeps it out of first
 * tries, which older versions of the app also count. */
export const PUZZLE_RETRY = 'knightly_retry';
const MIN_PERFECT = 5;

/** What an answer earned. One from before points were saved gets its base:
 * how hard it was, its speed and its run are not known. */
function earned({ kind, data }: SavedRecord) {
  if (typeof data.points === 'number') return data.points;
  const right = kind === 'puzzle_attempt' ? data.success : data.correct;
  return pointsFor({
    kind:
      kind === 'puzzle_attempt'
        ? 'puzzle'
        : kind === 'card_review'
          ? 'mistake'
          : 'question',
    outcome: right ? 'clean' : data.solved ? 'helped' : 'none',
  }).base;
}

export function pointsTotals(records: Records) {
  let points = 0;
  const puzzles = new Set<string>();
  const mistakes = new Set<string>();
  for (const record of records.values()) {
    const { kind, data } = record;
    if (kind === 'day') {
      if (data.perfect) points += PERFECT_BONUS;
      continue;
    }
    const puzzle =
      kind === 'puzzle_attempt' &&
      (data.source === 'knightly' || data.source === PUZZLE_RETRY);
    if (
      !puzzle &&
      kind !== 'card_review' &&
      kind !== 'threat_review' &&
      kind !== 'unannounced_answer'
    )
      continue;
    const value = earned(record);
    points += value;
    if (!value) continue;
    if (puzzle) puzzles.add(String(data.puzzle_id));
    if (kind === 'card_review') mistakes.add(`${data.game}/${data.ply}`);
  }
  return { points, puzzles: puzzles.size, mistakes: mistakes.size };
}

/** Whether every answer on `day` was a first try. A retry has its own record,
 * but the miss before it already says no. */
export function isPerfectDay(records: Records, day: string) {
  const answers = [...records.values()].flatMap(({ kind, data }) => {
    const at =
      kind === 'puzzle_attempt'
        ? data.source === 'knightly' && data.attempted_at
        : kind === 'unannounced_answer'
          ? data.answered_at
          : (kind === 'card_review' || kind === 'threat_review') &&
            data.reviewed_at;
    return at && localDay(new Date(String(at))) === day
      ? [!!(kind === 'puzzle_attempt' ? data.success : data.correct)]
      : [];
  });
  return answers.length >= MIN_PERFECT && answers.every(Boolean);
}

/** Puzzles solved on chess sites, one saved setting per site. An unreadable
 * one is left out. */
export function puzzleSites(records: Records): PuzzleSites {
  const read = (site: keyof PuzzleSites) =>
    puzzleSitesSchema.shape[site].safeParse(
      parsed(records.get(`setting/puzzles_${site}`)?.data.value) ?? undefined,
    ).data;
  const [chesscom, lichess] = [read('chesscom'), read('lichess')];
  return { ...(chesscom && { chesscom }), ...(lichess && { lichess }) };
}
