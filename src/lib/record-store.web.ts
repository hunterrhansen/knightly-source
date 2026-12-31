import {
  createStore,
  get,
  promisifyRequest,
  setMany,
  type UseStore,
} from 'idb-keyval';
import type { SavedRecord } from './api/record-sync';
import type { RecordStore, StoredPage } from './record-store-types';
import type { GameFacts } from './saved-games';

// Keys start with the owner and what they hold, so one account's entries of
// a kind are a single range.
type Part = 'account' | 'facts' | 'game' | 'record';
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
    const [account, facts, records] = await store('readonly', (entries) =>
      Promise.all([
        promisifyRequest<Account | undefined>(entries.get([owner, 'account'])),
        promisifyRequest<GameFacts[]>(entries.getAll(part(owner, 'facts'))),
        promisifyRequest<SavedRecord[]>(entries.getAll(part(owner, 'record'))),
      ]),
    );
    return {
      revision: account?.revision ?? 0,
      complete: account?.complete ?? false,
      facts,
      records,
    };
  },
  save: (owner, { games, records, revision, complete }) =>
    setMany(
      [
        ...games.flatMap(({ id, game, facts }): [IDBValidKey, unknown][] => [
          [[owner, 'game', id], game],
          [[owner, 'facts', id], facts],
        ]),
        ...records.map((record): [IDBValidKey, unknown] => [
          [owner, 'record', record.kind, record.id],
          record,
        ]),
        [[owner, 'account'], { revision, complete }],
      ],
      store,
    ),
  game: (owner, id) => get([owner, 'game', id], store),
  clear: (owner) =>
    store('readwrite', (entries) => {
      entries.delete(IDBKeyRange.bound([owner], [owner, []]));
      return promisifyRequest(entries.transaction);
    }),
};
