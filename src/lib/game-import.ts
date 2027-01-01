import { ApiError } from './api/api-error';
import type { ImportStatus } from './api/import-contract';
import type { SavedRecord } from './api/record-sync';
import {
  cursorAt,
  findAccount,
  gamesSince,
  ratingsOf,
  readPgn,
  type SiteAccount,
  type Source,
  siteNames,
} from './chess-sites';
import { getStockfish } from './engine/stockfish';
import type { UciEngine } from './engine/uci';
import { analyzeGame, stopIfAborted } from './game-analysis';
import { localDay, stamp } from './saved-days';
import { type GameFacts, gameKey, type SavedGame } from './saved-games';
import { settingOf } from './saved-practice';
import type { SavedRecords } from './saved-records';

/** Brings in new games and analyzes them on this device, newest first. All of
 * it can stop at any moment: what is saved stays, and the next run goes on
 * from there. */

export const limits = {
  max_accounts: 4,
  /** How far back a new account's first import reaches. */
  history_months: 24,
  /** Only this many of the newest games are analyzed: a full history would
   * keep a phone busy for a day. */
  max_analysed: 100,
};
/** Accounts are checked again on opening the app after this long. */
const CHECK_HOURS = 12;
export const DEFAULT_NODES = 500_000;
const HOUR_MS = 3_600_000;
const ENGINE_ERROR = 'Some games could not be analyzed on this device.';

function historyStart() {
  const start = new Date();
  start.setUTCMonth(start.getUTCMonth() - limits.history_months, 1);
  return start;
}

type LastRun = NonNullable<ImportStatus['last_run']>;
type Account = {
  id: string;
  source: Source;
  handle: string;
  data: SavedRecord['data'];
};
export type GameImport = {
  lookup: (
    source: Source,
    handle: string,
    signal?: AbortSignal,
  ) => Promise<SiteAccount>;
  connect: (source: Source, handle: string) => Promise<SiteAccount>;
  /** Stops following an account; its games stay. */
  remove: (source: string, handle: string) => Promise<void>;
  /** Starts a run unless one is going; returns whether it did. */
  start: () => boolean;
  /** Goes on with what an earlier run left, and checks for games when the
   * last check was a while ago. */
  resume: () => Promise<void>;
  status: () => ImportStatus & { step: string | null };
  /** Games still to be analyzed on this device. */
  waiting: () => Promise<GameFacts[]>;
};

export function createGameImport(
  records: SavedRecords,
  lifetime: AbortSignal,
  engine: () => UciEngine = getStockfish,
  /** Told when a run starts, saves something or ends. */
  changed: () => void = () => {},
): GameImport {
  let current: { started_at: string; step: string } | undefined;
  let last: LastRun | null = null;
  /** Games this device could not analyze; tried again after a restart. */
  const failed = new Set<string>();

  async function accounts(): Promise<Account[]> {
    return [...(await records.all()).values()].flatMap(({ kind, id, data }) =>
      kind === 'account' && !data.removed_at
        ? [
            {
              id,
              source: data.source as Source,
              handle: String(data.handle),
              data,
            },
          ]
        : [],
    );
  }
  async function waiting() {
    const { games } = await records.library();
    return games
      .slice(0, limits.max_analysed)
      .filter((game) => !game.analysed && !failed.has(game.key));
  }

  /** Saves the account's games that are not here yet, counting as it goes. */
  async function importGames(account: Account, saved: (count: number) => void) {
    const { id, source, handle, data } = account;
    const { games } = await records.library();
    const known = new Set(games.map((game) => game.key));
    const newest = games.find((game) => game.source === source)?.played_at;
    const start = historyStart();
    // Accounts from the old server have no place to go on from but their games.
    const cursor = data.import_cursor
      ? String(data.import_cursor)
      : cursorAt(source, newest ? new Date(newest) : start);
    for await (const batch of gamesSince(source, handle, cursor, lifetime)) {
      // It may have been removed meanwhile.
      const linked = (await accounts()).find((other) => other.id === id);
      if (!linked) break;
      const fresh = batch.games.filter((game) => !known.has(gameKey(game)));
      for (const game of fresh) known.add(gameKey(game));
      const imported_at = stamp(new Date());
      // Saved with the place to go on from, so neither is ever ahead.
      await records.change([
        ...fresh.map((game) => ({
          kind: 'game',
          id: gameKey(game),
          data: { ...game, imported_at },
        })),
        {
          kind: 'account',
          id,
          data: {
            ...linked.data,
            import_cursor: batch.cursor,
            ...(!batch.more && { checked_at: imported_at }),
          },
        },
      ]);
      saved(fresh.length);
      if (fresh.length) changed();
    }
  }

  /** Saves the account's ratings once a day: the sites do not say later what
   * they were. */
  async function saveRatings({ id, source, handle }: Account) {
    const now = new Date();
    const day = `${id}/${localDay(now)}`;
    if ((await records.all()).has(`rating_snapshot/${day}`)) return;
    const ratings = await ratingsOf(source, handle, lifetime);
    if (ratings)
      await records.change([
        {
          kind: 'rating_snapshot',
          id: day,
          data: {
            source,
            account: handle,
            kind: 'ratings',
            taken_at: stamp(now),
            data: JSON.stringify(ratings),
          },
        },
      ]);
  }

  async function analyze(facts: GameFacts) {
    const game = await records.game(facts.key);
    if (!game || game.analysis) return;
    const nodes = Number(settingOf(await records.all(), 'analysis_nodes'));
    const edits = await analyzeGame(
      engine(),
      facts.key,
      game,
      nodes || DEFAULT_NODES,
      game.pgn ? readPgn(game.pgn).clocks : [],
      lifetime,
    );
    // Another device may have finished it meanwhile: its analysis stays.
    const latest: SavedGame | undefined = await records.game(facts.key);
    if (!latest?.analysis) await records.change(edits);
  }

  async function run(fetching: boolean) {
    const errors: string[] = [];
    const started_at = stamp(new Date());
    let new_games = 0;
    let games_analysed = 0;
    const step = (name: string) => {
      stopIfAborted(lifetime);
      current = { started_at, step: name };
    };
    const failure = (error: unknown, otherwise: string) => {
      stopIfAborted(lifetime);
      const message = error instanceof ApiError ? error.message : otherwise;
      if (!errors.includes(message)) errors.push(message);
    };
    async function fetchGames() {
      step('sync:account');
      // What other devices already brought in must not be brought in again.
      await records.sync();
      for (const account of await accounts()) {
        step(`sync:${account.source}`);
        try {
          await importGames(account, (count) => {
            new_games += count;
          });
        } catch (error) {
          failure(
            error,
            `Could not save games from ${siteNames[account.source]}.`,
          );
          continue;
        }
        // The next check tries again; missing a day is not worth an alert.
        await saveRatings(account).catch(() => stopIfAborted(lifetime));
      }
    }
    try {
      if (fetching)
        await fetchGames().catch((error) =>
          failure(error, 'Could not check for new games. Try again.'),
        );
      for (;;) {
        const [next] = await waiting();
        if (!next) break;
        step('analyze');
        try {
          await analyze(next);
          games_analysed++;
          changed();
        } catch (error) {
          failed.add(next.key);
          failure(error, ENGINE_ERROR);
        }
      }
    } catch {
      // The session ended, or the saved games could not be read.
      errors.push('Could not finish. Try again.');
    } finally {
      current = undefined;
      last = {
        status: errors.length ? 'Needs attention' : 'Done',
        errors,
        started_at,
        finished_at: stamp(new Date()),
        new_games,
        games_analysed,
      };
      if (!lifetime.aborted) changed();
    }
  }
  function begin(fetching: boolean) {
    if (current || lifetime.aborted) return false;
    current = { started_at: stamp(new Date()), step: 'sync:account' };
    void run(fetching);
    changed();
    return true;
  }

  async function lookup(source: Source, handle: string, signal = lifetime) {
    const found = await findAccount(source, handle, signal);
    if (found) return found;
    throw new ApiError(
      'validation',
      `${siteNames[source]} has no account with that name.`,
      404,
    );
  }

  return {
    lookup,
    async connect(source, handle) {
      const account = await lookup(source, handle);
      const linked = await accounts();
      const id = `${source}:${account.handle.toLowerCase()}`;
      if (linked.some((other) => other.id.toLowerCase() === id)) return account;
      if (linked.length >= limits.max_accounts)
        throw new ApiError(
          'validation',
          `You can connect up to ${limits.max_accounts} accounts.`,
          409,
        );
      await records.change([
        {
          kind: 'account',
          id,
          data: {
            source,
            handle: account.handle,
            added_at: stamp(new Date()),
            import_cursor: cursorAt(source, historyStart()),
          },
        },
      ]);
      begin(true);
      return account;
    },
    async remove(source, handle) {
      const removed_at = stamp(new Date());
      const mine = (await accounts()).filter(
        (account) => account.source === source && account.handle === handle,
      );
      await records.change(
        mine.map(({ id, data }) => ({
          kind: 'account',
          id,
          data: { ...data, removed_at },
        })),
      );
    },
    start: () => begin(true),
    async resume() {
      const linked = await accounts();
      const before = stamp(new Date(Date.now() - CHECK_HOURS * HOUR_MS));
      const stale = linked.some(
        ({ data }) => String(data.checked_at ?? '') < before,
      );
      if (stale || (await waiting()).length) begin(stale);
    },
    status: () => ({
      queued: [],
      current_run: current
        ? { started_at: current.started_at, progress: null }
        : null,
      last_run: last,
      step: current?.step ?? null,
    }),
    waiting,
  };
}
