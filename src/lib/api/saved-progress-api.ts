import { loadPuzzles } from '../puzzles';
import { type GameFacts, moveCards } from '../saved-games';
import { journeyOf, nightOf, type Shown } from '../saved-journey';
import { suggestsTest } from '../saved-lessons';
import { practiceAt } from '../saved-practice';
import { overviewOf, patternsOf } from '../saved-progress';
import type { SavedRecords } from '../saved-records';
import { ApiError } from './api-error';
import type { ApiClient } from './client';
import { journeyMapSchema, keptNightSchema } from './journey-contract';
import { overviewSchema, patternsSchema } from './progress-contract';

type MoveCard =
  ReturnType<typeof moveCards> extends Map<number, infer T> ? T : never;

/** Progress and the path, answered from the account's data on this device. */
export function createSavedProgress(
  records: SavedRecords,
  answer: <T>(work: () => Promise<T>, signal?: AbortSignal) => Promise<T>,
): Pick<ApiClient, 'overview' | 'patterns' | 'journey' | 'keptNight'> {
  /** Moves already read, until their game changes. */
  const read = new WeakMap<GameFacts, Map<number, MoveCard>>();
  /** Names each move and its board, opening only the games shown. */
  async function named<T extends Shown>(moves: T[]) {
    const wanted = new Map<GameFacts, Set<number>>();
    for (const { game, ply } of moves)
      if (!read.get(game)?.has(ply))
        wanted.set(game, (wanted.get(game) ?? new Set()).add(ply));
    for (const [facts, plies] of wanted) {
      const game = await records.game(facts.key);
      if (game)
        read.set(
          facts,
          new Map([
            ...(read.get(facts) ?? []),
            ...moveCards(facts, game, plies),
          ]),
        );
    }
    return moves.flatMap(({ game, ply, ...rest }) => {
      const card = read.get(game)?.get(ply);
      return card ? [{ ...rest, ...card, game_id: game.id, ply }] : [];
    });
  }
  const load = async () => {
    const [library, all] = [await records.library(), await records.all()];
    return [library, all, practiceAt(library, all, new Date())] as const;
  };

  return {
    overview: (range, signal) =>
      answer(
        async () =>
          overviewSchema.parse(
            overviewOf(
              await records.library(),
              await records.all(),
              range,
              new Date(),
            ),
          ),
        signal,
      ),
    patterns: (range, signal) =>
      answer(
        async () => patternsSchema.parse(patternsOf(...(await load()), range)),
        signal,
      ),
    journey: (signal) =>
      answer(async () => {
        const { journey, saves } = journeyOf(...(await load()));
        if (saves.length) await records.change(saves);
        const { ahead, star_list, first_star, wards } = journey;
        const [library, all] = await load();
        const puzzles = await loadPuzzles();
        return journeyMapSchema.parse({
          ...journey,
          star_list: await named(star_list),
          wards: wards.map((ward) => ({
            ...ward,
            suggest_test_out:
              ward.state === 'current' &&
              suggestsTest(library, all, puzzles, ward.key),
          })),
          ahead: await Promise.all(
            ahead.map(async (day) => ({
              ...day,
              moves: await named(day.moves),
            })),
          ),
          first_star: first_star && ((await named([first_star]))[0] ?? null),
        });
      }, signal),
    keptNight: (date, signal) =>
      answer(async () => {
        const found = nightOf(...(await load()), date);
        if (!found)
          throw new ApiError('validation', 'That night was not kept.', 404);
        const { night, saves } = found;
        if (saves.length) await records.change(saves);
        return keptNightSchema.parse({
          ...night,
          moves: await named(night.moves),
        });
      }, signal),
  };
}
