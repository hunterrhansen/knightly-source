import { ApiError } from './api/api-error';
import type { RecordPage, SavedRecord } from './api/record-sync';
import type { RecordStore } from './record-store-types';
import {
  buildLibrary,
  type GameFacts,
  gameFacts,
  isCurrent,
  type Library,
  type SavedGame,
} from './saved-games';

export type SavedRecords = {
  /** The account's data, once it has been downloaded in full to this device.
   * Later calls answer from the device, online or not. */
  library: () => Promise<Library>;
  game: (key: string) => Promise<SavedGame | undefined>;
  /** Fetches what changed; does nothing while a sync is already running. */
  sync: () => Promise<void>;
  /** Called after a sync that changed something. */
  subscribe: (listener: () => void) => () => void;
  dispose: () => void;
  /** Ends the session and removes the account's data from this device. */
  clear: () => Promise<void>;
};

export function createSavedRecords({
  owner,
  store,
  fetchPage,
}: {
  owner: string;
  store: RecordStore;
  fetchPage: (since: number, lifetime: AbortSignal) => Promise<RecordPage>;
}): SavedRecords {
  const lifetime = new AbortController();
  const facts = new Map<string, GameFacts>();
  const records = new Map<string, SavedRecord>();
  const listeners = new Set<() => void>();
  let revision = 0;
  let complete = false;
  let library: Library | undefined;
  let opening: Promise<void> | undefined;
  let syncing: Promise<void> | undefined;
  const guard = () => {
    if (lifetime.signal.aborted)
      throw new ApiError('cancelled', 'Session ended.');
  };

  async function load() {
    const stored = await store.open(owner);
    for (const game of stored.facts) {
      let current: GameFacts | undefined = game;
      if (!isCurrent(game)) {
        // Worked out by an older version of the app: do it again from the game.
        const saved = await store.game(owner, game.key);
        current = saved && gameFacts(saved);
      }
      if (current) facts.set(current.key, current);
    }
    for (const record of stored.records)
      records.set(`${record.kind}/${record.id}`, record);
    ({ revision, complete } = stored);
  }
  function open() {
    opening ??= load().catch((error) => {
      opening = undefined;
      throw error;
    });
    return opening;
  }

  async function run() {
    await open();
    let changed = false;
    let more = true;
    while (more) {
      guard();
      const page = await fetchPage(revision, lifetime.signal);
      guard();
      const games = page.records
        .filter((record) => record.kind === 'game')
        .map(({ id, data }) => {
          const game = data as SavedGame;
          return { id, game, facts: gameFacts(game) };
        });
      const rest = page.records.filter((record) => record.kind !== 'game');
      const finished = complete || !page.more;
      if (page.records.length || finished !== complete)
        await store.save(owner, {
          games,
          records: rest,
          revision: page.revision,
          complete: finished,
        });
      for (const game of games) facts.set(game.facts.key, game.facts);
      for (const record of rest)
        records.set(`${record.kind}/${record.id}`, record);
      if (page.more && page.revision <= revision)
        throw new ApiError('invalid-response', 'Sync did not advance.');
      changed ||= page.records.length > 0;
      ({ revision, more } = page);
      complete = finished;
      library = undefined;
    }
    guard();
    if (changed) for (const listener of listeners) listener();
  }
  function sync() {
    syncing ??= run().finally(() => {
      syncing = undefined;
    });
    return syncing;
  }
  function dispose() {
    lifetime.abort();
    listeners.clear();
  }

  return {
    async library() {
      await open();
      if (!complete) await sync();
      guard();
      library ??= buildLibrary(facts.values(), records.values());
      return library;
    },
    async game(key) {
      const game = await store.game(owner, key);
      guard();
      return game;
    },
    sync,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose,
    async clear() {
      dispose();
      // A page already being saved must land before it is removed.
      await syncing?.catch(() => {});
      await store.clear(owner);
    },
  };
}
