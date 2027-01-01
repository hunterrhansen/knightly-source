import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import type { RecordStore, StoredGame } from './record-store-types';

let database: Promise<SQLiteDatabase> | undefined;
function open(): Promise<SQLiteDatabase> {
  database ??= (async () => {
    const db = await openDatabaseAsync('knightly-records.db');
    await db.execAsync(`
      pragma journal_mode = wal;
      create table if not exists records (
        owner text not null, kind text not null, id text not null,
        data text not null, facts text, primary key (owner, kind, id)
      );
      create table if not exists accounts (
        owner text primary key, revision integer not null, complete integer not null
      );
      create table if not exists changes (
        owner text not null, kind text not null, id text not null,
        updated_at text not null, data text not null, primary key (owner, kind, id)
      );`);
    return db;
  })().catch((error) => {
    database = undefined;
    throw error;
  });
  return database;
}

const PUT =
  'insert or replace into records (owner, kind, id, data, facts) values (?, ?, ?, ?, ?)';
const gameRow = (owner: string, { id, game, facts }: StoredGame) =>
  [owner, 'game', id, JSON.stringify(game), JSON.stringify(facts)] as const;

export const recordStore: RecordStore = {
  async open(owner) {
    const db = await open();
    const account = await db.getFirstAsync<{
      revision: number;
      complete: number;
    }>('select revision, complete from accounts where owner = ?', owner);
    const facts = await db.getAllAsync<{ facts: string }>(
      "select facts from records where owner = ? and kind = 'game'",
      owner,
    );
    const records = await db.getAllAsync<{
      kind: string;
      id: string;
      data: string;
    }>(
      "select kind, id, data from records where owner = ? and kind <> 'game'",
      owner,
    );
    const changes = await db.getAllAsync<{
      kind: string;
      id: string;
      updated_at: string;
      data: string;
    }>('select kind, id, updated_at, data from changes where owner = ?', owner);
    return {
      changes: changes.map((row) => ({ ...row, data: JSON.parse(row.data) })),
      revision: account?.revision ?? 0,
      complete: !!account?.complete,
      facts: facts.map((row) => JSON.parse(row.facts)),
      records: records.map((row) => ({ ...row, data: JSON.parse(row.data) })),
    };
  },
  async save(owner, page) {
    const db = await open();
    await db.withExclusiveTransactionAsync(async (transaction) => {
      const put = await transaction.prepareAsync(PUT);
      try {
        for (const game of page.games)
          await put.executeAsync(...gameRow(owner, game));
        for (const { kind, id, data } of page.records)
          await put.executeAsync(owner, kind, id, JSON.stringify(data), null);
      } finally {
        await put.finalizeAsync();
      }
      for (const { kind, id, updated_at } of page.sent ?? [])
        await transaction.runAsync(
          'delete from changes where owner = ? and kind = ? and id = ? and updated_at = ?',
          owner,
          kind,
          id,
          updated_at,
        );
      await transaction.runAsync(
        'insert or replace into accounts (owner, revision, complete) values (?, ?, ?)',
        owner,
        page.revision,
        page.complete ? 1 : 0,
      );
    });
  },
  async rework(owner, facts) {
    const db = await open();
    await db.withExclusiveTransactionAsync(async (transaction) => {
      for (const game of facts)
        await transaction.runAsync(
          "update records set facts = ? where owner = ? and kind = 'game' and id = ? and json_extract(facts, '$.version') < ?",
          JSON.stringify(game),
          owner,
          game.key,
          game.version,
        );
    });
  },
  async game(owner, id) {
    const db = await open();
    const row = await db.getFirstAsync<{ data: string }>(
      "select data from records where owner = ? and kind = 'game' and id = ?",
      owner,
      id,
    );
    return row ? JSON.parse(row.data) : undefined;
  },
  async change(owner, changes, games) {
    const db = await open();
    await db.withExclusiveTransactionAsync(async (transaction) => {
      for (const game of games)
        await transaction.runAsync(PUT, ...gameRow(owner, game));
      for (const { kind, id, updated_at, data } of changes)
        await transaction.runAsync(
          'insert or replace into changes (owner, kind, id, updated_at, data) values (?, ?, ?, ?, ?)',
          owner,
          kind,
          id,
          updated_at,
          JSON.stringify(data),
        );
    });
  },
  async clear(owner) {
    const db = await open();
    await db.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.runAsync('delete from records where owner = ?', owner);
      await transaction.runAsync('delete from accounts where owner = ?', owner);
    });
  },
};
