import type { RecordPage } from './api/record-sync';
import { createSavedApi } from './api/saved-api';
import type { RecordStore, StoredAccount } from './record-store-types';
import type { SavedGame } from './saved-games';
import { createSavedRecords } from './saved-records';

/** The device's storage, kept between launches of the app. */
function deviceStore(): RecordStore {
  const accounts = new Map<
    string,
    StoredAccount & { games: Map<string, SavedGame> }
  >();
  const account = (owner: string) => {
    const saved: StoredAccount & { games: Map<string, SavedGame> } =
      accounts.get(owner) ?? {
        facts: [],
        records: [],
        revision: 0,
        complete: false,
        games: new Map(),
      };
    accounts.set(owner, saved);
    return saved;
  };
  return {
    open: async (owner) => account(owner),
    async save(owner, page) {
      const saved = account(owner);
      for (const { id, game, facts } of page.games) {
        saved.games.set(id, game);
        saved.facts.push(facts);
      }
      saved.records.push(...page.records);
      saved.revision = page.revision;
      saved.complete = page.complete;
    },
    game: async (owner, id) => account(owner).games.get(id),
    clear: async (owner) => {
      accounts.delete(owner);
    },
  };
}
const game = (id: string, opponent: string) => ({
  kind: 'game',
  id: `chesscom:${id}`,
  data: {
    source: 'chesscom',
    source_id: id,
    white: 'me',
    black: opponent,
    opponent,
    user_color: 'white',
    rated: true,
    played_at: `2026-12-0${id}T10:00:00Z`,
    moves_san: 'e4 e5',
  },
});
const first: RecordPage = {
  records: [game('1', 'Ann')],
  revision: 5,
  more: true,
};
const second: RecordPage = {
  records: [game('2', 'Bob')],
  revision: 9,
  more: false,
};
const offline = async () => {
  throw new Error('offline');
};
const names = async (records: ReturnType<typeof createSavedRecords>) =>
  (await createSavedApi(records, () => true).games(1)).games.map(
    (row) => row.opponent,
  );

test('an interrupted first download resumes, then opens offline', async () => {
  const store = deviceStore();
  const interrupted = createSavedRecords({
    owner: 'a',
    store,
    fetchPage: async (since) => (since ? offline() : first),
  });
  // Half an account must not look like all of it.
  await expect(names(interrupted)).rejects.toThrow();
  const asked: number[] = [];
  const resumed = createSavedRecords({
    owner: 'a',
    store,
    fetchPage: async (since) => {
      asked.push(since);
      return second;
    },
  });
  expect(await names(resumed)).toEqual(['Bob', 'Ann']);
  expect(asked).toEqual([5]);
  const relaunched = createSavedRecords({
    owner: 'a',
    store,
    fetchPage: offline,
  });
  expect(await names(relaunched)).toEqual(['Bob', 'Ann']);
  const [row] = (await createSavedApi(relaunched, () => true).games(1)).games;
  const detail = await createSavedApi(relaunched, () => true).game(
    row?.id ?? 0,
  );
  expect(detail.san).toEqual(['e4', 'e5']);
});

test('one account never sees another’s games on the same device', async () => {
  const store = deviceStore();
  await createSavedRecords({
    owner: 'a',
    store,
    fetchPage: async () => ({ ...first, more: false }),
  }).sync();
  const other = createSavedRecords({
    owner: 'b',
    store,
    fetchPage: async () => second,
  });
  expect(await names(other)).toEqual(['Bob']);
});

test('signing out removes the data even while a page is being saved', async () => {
  const store = deviceStore();
  const save = store.save;
  let finish = () => {};
  let saving = () => {};
  const started = new Promise<void>((resolve) => {
    saving = resolve;
  });
  store.save = async (owner, page) => {
    saving();
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    await save(owner, page);
  };
  const records = createSavedRecords({
    owner: 'a',
    store,
    fetchPage: async () => second,
  });
  const syncing = records.sync().catch(() => {});
  await started;
  const cleared = records.clear();
  finish();
  await Promise.all([syncing, cleared]);
  expect(await store.open('a')).toMatchObject({ complete: false, facts: [] });
});

test('a change from another device refreshes the open app', async () => {
  const pages = [
    { ...first, more: false },
    { records: [], revision: 5, more: false },
    second,
  ];
  const records = createSavedRecords({
    owner: 'a',
    store: deviceStore(),
    fetchPage: async () => pages.shift() ?? second,
  });
  expect(await names(records)).toEqual(['Ann']);
  const changed = jest.fn();
  records.subscribe(changed);
  await records.sync();
  expect(changed).not.toHaveBeenCalled();
  await records.sync();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(await names(records)).toEqual(['Bob', 'Ann']);
});
