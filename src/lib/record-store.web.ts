import { createStore, get, promisifyRequest, type UseStore } from 'idb-keyval';
import type { RecordChange, SavedRecord } from './api/record-sync';
import type { RecordStore, StoredPage } from './record-store-types';
import type { GameFacts } from './saved-games';

// Keys start with the owner and what they hold, so one account's entries of
// a kind are a single range.
type Part = 'account' | 'facts' | 'game' | 'record' | 'change';
type Account = Pick<StoredPage, 'revision' | 'complete'>;
// Opened on first use: pages are also rendered at build time, without a browser.
let opened: UseStore | undefined;
const store: UseStore = (mode, work) => {
  opened ??= createStore('knightly-records', 'records');
  return opened(mode, work);
};
const part = (owner: string, name: Part) =>
  IDBKeyRange.bound([owner, name], [owner, name, []]);

export const recordStore: RecordStore = {
  async open(owner) {
    // One transaction, so another tab's sync is either all here or not at all.
    const [account, facts, records, changes] = await store(
      'readonly',
      (entries) =>
        Promise.all([
          promisifyRequest<Account | undefined>(
            entries.get([owner, 'account']),
          ),
          promisifyRequest<GameFacts[]>(entries.getAll(part(owner, 'facts'))),
          promisifyRequest<SavedRecord[]>(
            entries.getAll(part(owner, 'record')),
          ),
          promisifyRequest<RecordChange[]>(
            entries.getAll(part(owner, 'change')),
          ),
        ]),
    );
    return {
      revision: account?.revision ?? 0,
      complete: account?.complete ?? false,
      facts,
      records,
      changes,
    };
  },
  save: (owner, { games, records, revision, complete, sent = [] }) =>
    store('readwrite', (entries) => {
      for (const { id, game, facts } of games) {
        entries.put(game, [owner, 'game', id]);
        entries.put(facts, [owner, 'facts', id]);
      }
      for (const record of records)
        entries.put(record, [owner, 'record', record.kind, record.id]);
      for (const { kind, id, updated_at } of sent) {
        const waiting = entries.get([owner, 'change', kind, id]);
        waiting.onsuccess = () => {
          if (waiting.result?.updated_at === updated_at)
            entries.delete([owner, 'change', kind, id]);
        };
      }
      entries.put({ revision, complete }, [owner, 'account']);
      return promisifyRequest(entries.transaction);
    }),
  rework: (owner, facts) =>
    store('readwrite', (entries) => {
      for (const game of facts) {
        const key = [owner, 'facts', game.key];
        const saved = entries.get(key);
        saved.onsuccess = () => {
          if (saved.result?.version < game.version) entries.put(game, key);
        };
      }
      return promisifyRequest(entries.transaction);
    }),
  game: (owner, id) => get([owner, 'game', id], store),
  change: (owner, changes, games) =>
    store('readwrite', (entries) => {
      for (const { id, game, facts } of games) {
        entries.put(game, [owner, 'game', id]);
        entries.put(facts, [owner, 'facts', id]);
      }
      for (const change of changes)
        entries.put(change, [owner, 'change', change.kind, change.id]);
      return promisifyRequest(entries.transaction);
    }),
  clear: (owner) =>
    store('readwrite', (entries) => {
      for (const name of ['account', 'facts', 'game', 'record'] as const)
        entries.delete(part(owner, name));
      return promisifyRequest(entries.transaction);
    }),
};
