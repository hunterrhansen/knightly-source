import type { SavedRecord } from './api/record-sync';
import type { GameFacts, SavedGame } from './saved-games';

/** What one page of sync changes on the device. */
export type StoredPage = {
  games: { id: string; game: SavedGame; facts: GameFacts }[];
  records: SavedRecord[];
  revision: number;
  /** Whether the account has been downloaded in full at least once. */
  complete: boolean;
};
export type StoredAccount = {
  facts: GameFacts[];
  records: SavedRecord[];
  revision: number;
  complete: boolean;
};
/** One account's records on this device. A whole game is about 30 KB, so games
 * are kept apart from the short facts the games list needs. */
export type RecordStore = {
  open: (owner: string) => Promise<StoredAccount>;
  /** Saves a page and its revision together, so neither is ever ahead. */
  save: (owner: string, page: StoredPage) => Promise<void>;
  game: (owner: string, id: string) => Promise<SavedGame | undefined>;
  clear: (owner: string) => Promise<void>;
};
