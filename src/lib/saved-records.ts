import { hashKey } from '@tanstack/react-query';
import { ApiError } from './api/api-error';
import {
  PAGE_SIZE,
  type RecordChange,
  type RecordPage,
  type SavedRecord,
} from './api/record-sync';
import type { RecordStore, StoredGame } from './record-store-types';
import {
  buildLibrary,
  type GameFacts,
  gameFacts,
  isCurrent,
  type Library,
  quickFacts,
  readable,
  type SavedGame,
} from './saved-games';

export type SavedRecords = {
  /** The account's data, once it has been downloaded in full to this device.
   * Later calls answer from the device, online or not. */
  library: () => Promise<Library>;
  game: (key: string) => Promise<SavedGame | undefined>;
  /** Every record but the games, by `kind/id`, with this device's edits. */
  all: () => Promise<ReadonlyMap<string, SavedRecord>>;
  /** Saves edits on this device, then sends them when it is online. */
  change: (edits: SavedRecord[]) => Promise<void>;
  /** Sends this device's edits, then fetches what changed; does nothing while a sync is already running. */
  sync: () => Promise<void>;
  /** Called after a sync that changed something. */
  subscribe: (listener: () => void) => () => void;
  /** Tries for a few seconds to send edits still waiting. */
  flush: () => Promise<void>;
  dispose: () => void;
  /** Ends the session and removes the account's data from this device.
   * Edits the server never got stay, for the next time the account opens. */
  clear: () => Promise<void>;
};

/** Pages asked for at once when there is more than one. */
const PARALLEL = 4;
/** Edits sent at once; the server takes up to 500. A game is as large as
 * many of the others. */
const MAX_SENT = 200;
const GAME_SIZE = 8;
const FLUSH_MS = 5000;
/** Games worked out between saves, so closing the app loses little. A page with
 * more than this is shown first and worked out in the background. */
const REWORKED = 20;
/** One game can take a phone a fifth of a second, so taps and answers get a
 * turn after each. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The first edits that fit in one request. */
function firstBatch(edits: Iterable<RecordChange>) {
  const batch: RecordChange[] = [];
  let size = 0;
  for (const edit of edits) {
    size += edit.kind === 'game' ? GAME_SIZE : 1;
    if (size > MAX_SENT) break;
    batch.push(edit);
  }
  return batch;
}
const storedGame = ({ id, data }: SavedRecord, work = gameFacts) => {
  const game = data as SavedGame;
  return { id, game, facts: work(game) };
};
const keyOf = ({ kind, id }: SavedRecord) => `${kind}/${id}`;

export function createSavedRecords({
  owner,
  store,
  fetchPage,
}: {
  owner: string;
  store: RecordStore;
  fetchPage: (
    since: number,
    lifetime: AbortSignal,
    changes: RecordChange[],
  ) => Promise<RecordPage>;
}): SavedRecords {
  const lifetime = new AbortController();
  const facts = new Map<string, GameFacts>();
  const records = new Map<string, SavedRecord>();
  const unsent = new Map<string, RecordChange>();
  const listeners = new Set<() => void>();
  let revision = 0;
  let complete = false;
  let library: Library | undefined;
  let opening: Promise<void> | undefined;
  let syncing: Promise<void> | undefined;
  let naming = false;
  /** Facts not to work out twice, as when their game could not be read. */
  const attempted = new Set<GameFacts>();
  const guard = () => {
    if (lifetime.signal.aborted)
      throw new ApiError('cancelled', 'Session ended.');
  };

  async function load() {
    const stored = await store.open(owner);
    ({ revision, complete } = stored);
    for (const game of stored.facts) facts.set(game.key, readable(game));
    for (const record of stored.records) records.set(keyOf(record), record);
    for (const change of stored.changes) {
      unsent.set(keyOf(change), change);
      // An unsent game is stored with the others already.
      if (change.kind !== 'game') records.set(keyOf(change), change);
    }
    void catchUp();
  }
  /** Works out games from a large download, or from an older version of the
   * app. Screens show what is known meanwhile: hundreds take a phone minutes. */
  async function catchUp() {
    if (naming) return;
    naming = true;
    try {
      for (;;) {
        const outdated = [...facts.values()].filter(
          (game) => !isCurrent(game) && !attempted.has(game),
        );
        if (!outdated.length) break;
        for (const game of outdated) attempted.add(game);
        await rework(outdated);
        guard();
        for (const listener of listeners) listener();
      }
    } catch {
      // What is left is worked out when the app next opens.
    } finally {
      naming = false;
    }
  }
  /** Works these games' facts out again and keeps the result. */
  async function rework(outdated: GameFacts[]) {
    for (let i = 0; i < outdated.length; i += REWORKED) {
      const done: [GameFacts, GameFacts][] = [];
      for (const old of outdated.slice(i, i + REWORKED)) {
        await pause();
        guard();
        const game = await store.game(owner, old.key);
        if (game) done.push([old, gameFacts(game)]);
      }
      guard();
      // A game that arrived meanwhile has newer facts, or is worked out next.
      const kept = done.filter(([old]) => facts.get(old.key) === old);
      await store.rework(
        owner,
        kept.map(([, game]) => game),
      );
      for (const [old, game] of kept)
        if (facts.get(old.key) === old) facts.set(old.key, game);
      library = undefined;
    }
  }
  function open() {
    opening ??= load().catch((error) => {
      opening = undefined;
      throw error;
    });
    return opening;
  }

  /** Pages after what is saved. Revisions are whole numbers and a full page
   * holds PAGE_SIZE of them, so a page reaches at least the start of the next
   * and no record can fall between two pages. */
  function fetchPages(count: number, changes: RecordChange[]) {
    const from = revision;
    return Array.from({ length: count }, (_, index) => {
      const page = fetchPage(
        from + index * PAGE_SIZE,
        lifetime.signal,
        changes,
      );
      // Pages are read in order; one that is never read must not go unhandled.
      page.catch(() => {});
      return page;
    });
  }

  async function run() {
    await open();
    let changed = false;
    let more = true;
    let count = 1;
    while (more || unsent.size) {
      guard();
      const start = revision;
      // The answer to the edits holds them as merged with other devices'.
      const sent = firstBatch(unsent.values());
      for (const next of fetchPages(sent.length ? 1 : count, sent)) {
        const page = await next;
        guard();
        // Pages overlap where revision numbers are missing. A later one that
        // adds nothing is dropped, whatever it says about what follows.
        if (revision > start && page.revision <= revision) continue;
        if (page.more && page.revision <= revision)
          throw new ApiError('invalid-response', 'Sync did not advance.');
        /** An edit made meanwhile is newer; it is sent next. */
        const isEdited = (record: SavedRecord) => {
          const waiting = unsent.get(keyOf(record));
          return !!waiting && !sent.includes(waiting);
        };
        const arrived: [SavedRecord, StoredGame][] = [];
        const played = page.records.filter(({ kind }) => kind === 'game');
        const many = played.length > REWORKED;
        for (const record of played) {
          if (!many) await pause();
          arrived.push([
            record,
            storedGame(record, many ? quickFacts : gameFacts),
          ]);
        }
        guard();
        const games = arrived.flatMap(([record, game]) =>
          isEdited(record) ? [] : [game],
        );
        const rest = page.records.filter((record) => record.kind !== 'game');
        const finished = complete || !page.more;
        if (page.records.length || sent.length || finished !== complete)
          await store.save(owner, {
            games,
            records: rest,
            revision: page.revision,
            complete: finished,
            sent,
          });
        for (const change of sent)
          if (unsent.get(keyOf(change)) === change)
            unsent.delete(keyOf(change));
        for (const game of games) facts.set(game.facts.key, game.facts);
        for (const record of rest) {
          const key = keyOf(record);
          if (unsent.has(key)) continue;
          const old = records.get(key);
          records.set(key, record);
          // This device's own edits coming back are no news.
          changed ||=
            !old ||
            !sent.some((change) => keyOf(change) === key) ||
            hashKey([old.data]) !== hashKey([record.data]);
        }
        changed ||= games.length > 0;
        ({ revision, more } = page);
        complete = finished;
        library = undefined;
        if (!more) break;
      }
      count = PARALLEL;
    }
    guard();
    if (changed) for (const listener of listeners) listener();
    void catchUp();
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

  async function ready() {
    await open();
    if (!complete) await sync();
    guard();
  }

  return {
    async library() {
      await ready();
      library ??= buildLibrary(facts.values(), records.values());
      return library;
    },
    async game(key) {
      const game = await store.game(owner, key);
      guard();
      return game;
    },
    async all() {
      await ready();
      return records;
    },
    async change(edits) {
      await open();
      guard();
      const updated_at = new Date().toISOString();
      const changes = edits.map((edit) => ({ ...edit, updated_at }));
      const games = changes
        .filter(({ kind }) => kind === 'game')
        .map((record) => storedGame(record));
      await store.change(owner, changes, games);
      for (const change of changes) {
        unsent.set(keyOf(change), change);
        if (change.kind !== 'game') records.set(keyOf(change), change);
      }
      for (const game of games) facts.set(game.facts.key, game.facts);
      library = undefined;
      // Offline, they wait on the device for the next sync.
      sync().catch(() => {});
    },
    sync,
    async flush() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, FLUSH_MS);
      });
      if (unsent.size) await Promise.race([sync().catch(() => {}), limit]);
      clearTimeout(timer);
    },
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
