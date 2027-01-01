import type { RecordChange, SavedRecord } from './api/record-sync';
import type { GameFacts, SavedGame } from './saved-games';

export type StoredGame = { id: string; game: SavedGame; facts: GameFacts };
/** What one page of sync changes on the device. */
export type StoredPage = {
  games: StoredGame[];
  records: SavedRecord[];
  revision: number;
  /** Whether the account has been downloaded in full at least once. */
  complete: boolean;
  /** Changes the server now has: they stop waiting, unless made again since. */
  sent?: RecordChange[];
};
export type StoredAccount = {
  facts: GameFacts[];
  records: SavedRecord[];
  revision: number;
  complete: boolean;
  /** Edits made here that the server does not have yet. */
  changes: RecordChange[];
};
/** One account's records on this device. A whole game is about 30 KB, so games
 * are kept apart from the short facts the games list needs. */
export type RecordStore = {
  open: (owner: string) => Promise<StoredAccount>;
  /** Saves a page and its revision together, so neither is ever ahead. */
  save: (owner: string, page: StoredPage) => Promise<void>;
  /** Replaces the facts of games still holding an older version of them.
   * Games themselves, and facts saved meanwhile, stay as they are. */
  rework: (owner: string, facts: readonly GameFacts[]) => Promise<void>;
  game: (owner: string, id: string) => Promise<SavedGame | undefined>;
  /** Keeps edits on this device until the server has them. The games among
   * them are `games`, which are also readable at once. */
  change: (
    owner: string,
    changes: readonly RecordChange[],
    games: readonly StoredGame[],
  ) => Promise<void>;
  /** Removes the account's data, except edits that were never sent. */
  clear: (owner: string) => Promise<void>;
};
