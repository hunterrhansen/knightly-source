import type {
  RecordStore,
  StoredAccount,
  StoredGame,
} from './record-store-types';
import type { SavedGame } from './saved-games';

/** The device's storage, kept between launches of the app. */
export function deviceStore(): RecordStore {
  const accounts = new Map<
    string,
    StoredAccount & { games: Map<string, SavedGame> }
  >();
  const account = (owner: string) => {
    const saved: StoredAccount & { games: Map<string, SavedGame> } =
      accounts.get(owner) ?? {
        facts: [],
        records: [],
        changes: [],
        revision: 0,
        complete: false,
        games: new Map(),
      };
    accounts.set(owner, saved);
    return saved;
  };
  const putGames = (
    saved: ReturnType<typeof account>,
    games: readonly StoredGame[],
  ) => {
    for (const { id, game, facts } of games) {
      saved.games.set(id, game);
      saved.facts = saved.facts.filter(({ key }) => key !== id);
      saved.facts.push(facts);
    }
  };
  return {
    open: async (owner) => account(owner),
    async save(owner, page) {
      const saved = account(owner);
      putGames(saved, page.games);
      const keys = page.records.map(({ kind, id }) => `${kind}/${id}`);
      saved.records = saved.records.filter(
        ({ kind, id }) => !keys.includes(`${kind}/${id}`),
      );
      saved.records.push(...page.records);
      saved.changes = saved.changes.filter(
        (change) => !page.sent?.includes(change),
      );
      saved.revision = page.revision;
      saved.complete = page.complete;
    },
    async rework(owner, facts) {
      const saved = account(owner);
      saved.facts = saved.facts.map(
        (old) =>
          facts.find(
            ({ key, version }) => key === old.key && old.version < version,
          ) ?? old,
      );
    },
    game: async (owner, id) => account(owner).games.get(id),
    async change(owner, changes, games) {
      const saved = account(owner);
      saved.changes.push(...changes);
      putGames(saved, games);
    },
    async clear(owner) {
      const { changes } = account(owner);
      accounts.delete(owner);
      account(owner).changes = changes;
    },
  };
}
