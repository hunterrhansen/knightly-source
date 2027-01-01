import { DEFAULT_NODES, type GameImport, limits } from '../game-import';
import { localDay } from '../saved-days';
import { puzzleSites } from '../saved-points';
import { puzzlesOf, settingOf, settingRecord } from '../saved-practice';
import type { SavedRecords } from '../saved-records';
import type { ApiClient } from './client';
import { settingsSchema } from './settings-contract';
import { watchSchema } from './today-contract';

/** About what an analyzed game takes on the device. */
const GAME_BYTES = 30_000;

/** Settings, the watch and the export, kept with the account's other data. */
export function createSavedSettings(
  records: SavedRecords,
  answer: <T>(work: () => Promise<T>, signal?: AbortSignal) => Promise<T>,
  imports: GameImport,
) {
  const save = (key: string, value: unknown) =>
    records.change([settingRecord(key, value)]);
  return {
    settings: (signal) =>
      answer(async () => {
        const { games, accounts } = await records.library();
        const all = await records.all();
        const { current_run, last_run } = imports.status();
        const checked = new Map(
          [...all.values()]
            .filter(({ kind }) => kind === 'account')
            .map(({ data }) => [`${data.source}:${data.handle}`, data]),
        );
        const reviews = [...all.values()].filter(
          ({ kind, data }) => kind === 'card_review' && data.rating,
        ).length;
        return settingsSchema.parse({
          accounts: accounts.map(({ source, handle }) => ({
            source,
            handle,
            synced_through:
              checked
                .get(`${source}:${handle}`)
                ?.checked_at?.toString()
                .slice(0, 10) ?? null,
          })),
          running: !!current_run,
          last_run,
          earlier_runs: [],
          current_run,
          engine: 'Stockfish 19, on this device',
          nodes: Number(settingOf(all, 'analysis_nodes')) || DEFAULT_NODES,
          pace: settingOf(all, 'review_pace') ?? 'standard',
          puzzles: puzzlesOf(all),
          // This device cannot fit the schedule to your answers.
          fsrs: { personal: false, reviews, needed: 0, tuned_reviews: null },
          your_data: {
            games: games.length,
            analysed: games.filter((game) => game.analysed).length,
            first_game: games.at(-1)?.played_at ?? null,
            approx_bytes: games.length * GAME_BYTES,
          },
          limits,
          puzzle_sites: puzzleSites(all),
        });
      }, signal),
    setAnalysis: (nodes, signal) =>
      answer(async () => {
        await save('analysis_nodes', nodes);
        return { nodes };
      }, signal),
    setPractice: (pace, signal) =>
      answer(async () => {
        await save('review_pace', pace);
        return { pace };
      }, signal),
    setPuzzles: (chosen, signal) =>
      answer(async () => {
        await records.change(
          Object.entries(chosen).map(([key, value]) =>
            settingRecord(`puzzle_${key}`, value),
          ),
        );
        return puzzlesOf(await records.all());
      }, signal),
    // The device's own calendar already decides the day.
    setTimezone: async (timezone) => ({ timezone, day: localDay(new Date()) }),
    setWatch: ({ time, anchor }, signal) =>
      answer(async () => {
        const watch = { time, anchor, set_on: localDay(new Date()) };
        await save('watch', watch);
        return watchSchema.parse(watch);
      }, signal),
    setSitePuzzles: (site, count, signal) =>
      answer(async () => {
        await save(
          `puzzles_${site}`,
          count && { ...count, on: localDay(new Date()) },
        );
      }, signal),
    saveLichessResults: (results, signal) =>
      answer(async () => {
        const known = new Set(
          [...(await records.all()).values()].flatMap(({ kind, data }) =>
            kind === 'puzzle_attempt' && data.source === 'lichess'
              ? [data.puzzle_id]
              : [],
          ),
        );
        const fresh = results.filter(({ id }) => !known.has(id));
        // The old server's records, without what the puzzle's ID already says.
        await records.change(
          fresh.map(({ id, at, correct, rating, themes }) => ({
            kind: 'puzzle_attempt',
            id: `lichess/${id}`,
            data: {
              source: 'lichess',
              puzzle_id: id,
              attempted_at: at,
              success: correct,
              puzzle_rating: rating,
              themes: JSON.stringify(themes),
            },
          })),
        );
      }, signal),
    exportData: (signal) =>
      answer(async () => {
        const { games } = await records.library();
        const parts = ['{"records":[\n'];
        for (const { kind, id, data } of (await records.all()).values())
          parts.push(JSON.stringify({ kind, id, data }), ',\n');
        for (const [index, { key }] of games.entries())
          parts.push(
            index ? ',\n' : '',
            JSON.stringify({
              kind: 'game',
              id: key,
              data: await records.game(key),
            }),
          );
        // Without games, the last record's comma would be left over.
        if (!games.length && parts.length > 1) parts.pop();
        parts.push('\n]}\n');
        return new Blob(parts, { type: 'application/json' });
      }, signal),
    removeConnection: (source, handle, signal) =>
      answer(() => imports.remove(source, handle), signal),
  } satisfies Partial<ApiClient>;
}
