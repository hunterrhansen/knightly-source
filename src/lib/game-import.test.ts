import { Chess } from 'chess.js';
import type { RecordChange } from './api/record-sync';
import { createSavedApi } from './api/saved-api';
import type { UciEngine } from './engine/uci';
import { createGameImport } from './game-import';
import { createSavedRecords } from './saved-records';
import { deviceStore } from './test-device-store';

// Black's last move leaves a queen where White takes it for nothing.
const pgn = (id: string, day: number) => `[White "Ann"]
[Black "me"]
[Result "1-0"]
[UTCDate "2026.12.0${day}"]
[UTCTime "10:00:00"]
[TimeControl "600"]
[Link "${id}"]

1. e4 {[%clk 0:09:50]} 1... e5 {[%clk 0:09:55]} 2. Nf3 {[%clk 0:09:40]} 2... Qg5 {[%clk 0:09:30]} 3. Nxg5 {[%clk 0:09:20]} 1-0`;
const siteGame = (id: string, day: number) => ({
  uuid: id,
  url: `https://www.chess.com/game/live/${id}`,
  rules: 'chess',
  time_class: 'rapid',
  rated: true,
  pgn: pgn(id, day),
});

/** Chess.com, with each month's games and the account's stats. */
function site(
  months: Record<string, unknown[]>,
  failing: string[] = [],
  stats = {},
) {
  const asked: string[] = [];
  global.fetch = jest.fn(async (url: string) => {
    if (url.endsWith('/stats'))
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(stats),
      };
    const path = url.split('/games/')[1] ?? '';
    asked.push(path);
    if (failing.includes(path)) throw new TypeError('offline');
    const body =
      path === 'archives'
        ? { archives: Object.keys(months).map((month) => `x/games/${month}`) }
        : { games: months[path] };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  }) as unknown as typeof fetch;
  return asked;
}
/** The account's server: it keeps what devices send. */
function server() {
  const kept: (RecordChange & { revision: number })[] = [];
  let revision = 0;
  return async (since: number, _: AbortSignal, changes: RecordChange[]) => {
    for (const change of changes) {
      const old = kept.findIndex(
        ({ kind, id }) => kind === change.kind && id === change.id,
      );
      if (old >= 0) kept.splice(old, 1);
      kept.push({ ...change, revision: ++revision });
    }
    const records = kept.filter((record) => record.revision > since);
    return { records, revision, more: false };
  };
}
/** Sees that Black's queen move loses the queen, and nothing else. */
const engine: UciEngine = {
  ready: async () => 'Test engine',
  search: async ({ fen }) => {
    const [, turn] = fen.split(' ');
    const hanging = fen.includes('4p1q1');
    const line = (multipv: number, value: number, pv: string[]) => ({
      multipv,
      depth: 20,
      score: { type: 'cp' as const, value },
      pv,
    });
    if (hanging && turn === 'w')
      return { bestmove: null, lines: [line(1, 900, ['f3g5'])] };
    if (fen.includes('4p1N1'))
      return { bestmove: null, lines: [line(1, -900, ['a7a6'])] };
    const [first = '', second = ''] = new Chess(fen)
      .moves({ verbose: true })
      .map((move) => move.lan)
      .sort((a) => (a === 'b8c6' ? -1 : 0));
    return {
      bestmove: null,
      lines: [line(1, 0, [first]), line(2, -90, [second])],
    };
  },
};
const account = (cursor: string) => ({
  kind: 'account',
  id: 'chesscom:me',
  data: { source: 'chesscom', handle: 'me', import_cursor: cursor },
});
async function device(fetchPage: ReturnType<typeof server>) {
  const records = createSavedRecords({
    owner: 'a',
    store: deviceStore(),
    fetchPage,
  });
  await records.sync();
  const imports = createGameImport(
    records,
    new AbortController().signal,
    () => engine,
  );
  const api = createSavedApi(records, () => true, imports);
  async function run() {
    expect(imports.start()).toBe(true);
    while (imports.status().current_run)
      await new Promise((resolve) => setTimeout(resolve, 1));
    return imports.status().last_run;
  }
  return { records, api, run };
}

test('an import cut off half way keeps its games and goes on without duplicates', async () => {
  const fetchPage = server();
  const { records, api, run } = await device(fetchPage);
  await records.change([account('2026/11')]);
  const months = {
    '2026/10': [siteGame('too-old', 1)],
    '2026/11': [siteGame('a', 1)],
    '2026/12': [siteGame('b', 2)],
  };
  site(months, ['2026/12']);
  expect(await run()).toMatchObject({
    new_games: 1,
    errors: ['Could not reach Chess.com. Check your connection.'],
  });
  expect((await api.games(1)).total).toBe(1);

  const asked = site({
    ...months,
    '2026/12': [siteGame('b', 2), siteGame('c', 3)],
  });
  expect(await run()).toMatchObject({ new_games: 2, errors: [] });
  expect(asked).toEqual(['archives', '2026/11', '2026/12']);
  site(months);
  expect(await run()).toMatchObject({ new_games: 0 });

  // Another device has the games from the account, so it adds none either.
  const other = await device(fetchPage);
  expect(await other.run()).toMatchObject({ new_games: 0 });
  expect((await other.api.games(1)).total).toBe(3);
});

test('each day keeps the first ratings an update saw', async () => {
  const { records, run } = await device(server());
  await records.change([account('2026/12')]);
  const rated = (rating: number) => ({
    chess_rapid: { last: { rating } },
    tactics: { highest: { rating: 2100 }, lowest: { rating: 800 } },
  });
  site({}, [], rated(1500));
  await run();
  site({}, [], rated(1510));
  await run();
  const snapshots = [...(await records.all()).values()].filter(
    ({ kind }) => kind === 'rating_snapshot',
  );
  expect(snapshots).toHaveLength(1);
  expect(JSON.parse(String(snapshots[0]?.data.data))).toEqual({
    rapid: 1500,
    puzzle_highest: 2100,
    puzzle_lowest: 800,
  });
});

test('a mistake in a new game becomes a practice position', async () => {
  const { records, api, run } = await device(server());
  await records.change([account('2026/12')]);
  site({ '2026/12': [siteGame('a', 1)] });
  expect(await run()).toMatchObject({ games_analysed: 1, errors: [] });
  // It is asked twice: what the move allowed, and the move to find instead.
  expect(await api.deck()).toMatchObject({
    threat_item: { played_san: 'Qg5', threats: [{ san: 'Nxg5' }] },
    lesson: { done: 0, total: 10 },
    new: 1,
  });
  const game = await records.game('chesscom:a');
  expect(game?.analysis).toMatchObject({
    engine: 'Test engine',
    nodes: 500_000,
    user_blunders: 1,
  });
});
