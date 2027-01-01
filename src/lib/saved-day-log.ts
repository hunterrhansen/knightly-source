import type { SavedRecord } from './api/record-sync';
import type { DayLog } from './api/today-contract';
import { localDay, savedDays, streakDays } from './saved-days';
import type { Library } from './saved-games';
import { positionKey } from './saved-practice';
import { gradedAnswers, puzzleTries } from './saved-progress';

/** What one day held, or holds so far when it is still to come: first answers
 * in practice, games played and the positions due. */
export function dayLogOf(
  library: Library,
  records: ReadonlyMap<string, SavedRecord>,
  date: string,
  now: Date,
): DayLog {
  const on = (at: unknown) => localDay(new Date(String(at))) === date;
  const cards = new Set<string>();
  let due = 0;
  for (const { kind, data } of records.values()) {
    if (kind !== 'mistake_card') continue;
    cards.add(positionKey(String(data.game), Number(data.ply)));
    if (data.due === date && !data.suspended_at) due++;
  }
  // The first answer to each question is the one that counts.
  const first = new Map<string, boolean>();
  const count = (key: string, correct: boolean) =>
    first.has(key) || first.set(key, correct);
  for (const { key, at, correct } of gradedAnswers(library, records))
    if (on(at)) count(key, correct);
  for (const { at, id, own, correct } of puzzleTries(records))
    if (own && on(at)) count(`puzzle ${id}`, correct);
  for (const { kind, data } of records.values()) {
    const key = positionKey(String(data.game), Number(data.ply));
    // A position asks its own threat question, which is part of its answer.
    if (kind === 'threat_review' && !cards.has(key) && on(data.reviewed_at))
      count(`threat ${key}`, !!data.correct);
    if (
      kind === 'unannounced_answer' &&
      data.kind !== 'retry' &&
      on(data.answered_at)
    )
      count(`move ${key}`, !!data.correct);
  }
  const games = library.games.filter(
    (game) => game.played_at && on(game.played_at),
  );
  const [day] = streakDays(
    savedDays(records.values()),
    localDay(now),
    date,
    date,
  );
  return {
    date,
    state: day?.state ?? 'none',
    night: day?.night ?? null,
    answered: first.size,
    right: [...first.values()].filter(Boolean).length,
    games: games.length,
    won: games.filter((game) => game.outcome === 'win').length,
    due,
  };
}
