import { Chess } from 'chess.js';
import type { Deck } from './api/practice-contract';
import type { RecordPage } from './api/record-sync';
import { createSavedApi } from './api/saved-api';
import { loadPuzzles, servedPuzzle } from './puzzles';
import type { RecordStore } from './record-store-types';
import { savedDays, streakOf } from './saved-days';
import { isCurrent } from './saved-games';
import { puzzleTries } from './saved-progress';
import { createSavedRecords } from './saved-records';
import { deviceStore } from './test-device-store';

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

/** The server's page rule: what changed after `since`, oldest first. */
const server =
  (revisions: number[]) =>
  async (since: number): Promise<RecordPage> => {
    const after = revisions.filter((revision) => revision > since);
    const page = after.slice(0, 200);
    return {
      records: page.map((revision) => ({
        kind: 'player',
        id: `p${revision}`,
        data: {},
      })),
      revision: page.at(-1) ?? since,
      more: after.length > page.length,
    };
  };

test.each([
  ['one after another', (n: number) => n + 1],
  ['shared with other accounts', (n: number) => 5000 + n * 3],
  ['in distant groups', (n: number) => n + 1 + (n > 450 ? 9000 : 0)],
])(
  'a large download saves every record once numbered %s',
  async (_, number) => {
    const revisions = Array.from({ length: 1234 }, (_, n) => number(n));
    const store = deviceStore();
    const records = createSavedRecords({
      owner: 'a',
      store,
      fetchPage: server(revisions),
    });
    await records.sync();
    const saved = await store.open('a');
    expect(new Set(saved.records.map((record) => record.id)).size).toBe(1234);
    expect(saved).toMatchObject({ complete: true, revision: revisions.at(-1) });
  },
);

test('a page lost among several is asked for again, not skipped', async () => {
  const revisions = Array.from({ length: 900 }, (_, n) => n + 1);
  const store = deviceStore();
  const answer = server(revisions);
  const interrupted = createSavedRecords({
    owner: 'a',
    store,
    fetchPage: (since) => (since === 400 ? offline() : answer(since)),
  });
  await expect(interrupted.sync()).rejects.toThrow('offline');
  expect(await store.open('a')).toMatchObject({
    complete: false,
    revision: 400,
  });
  await createSavedRecords({ owner: 'a', store, fetchPage: answer }).sync();
  const saved = await store.open('a');
  expect(new Set(saved.records.map((record) => record.id)).size).toBe(900);
  expect(saved.complete).toBe(true);
});

/** A game whose first move is a practice card that was due yesterday. */
const played = {
  kind: 'game',
  id: 'chesscom:9',
  data: {
    ...game('9', 'Cy').data,
    analysis: {},
    moves: [
      {
        ply: 1,
        color: 'white',
        is_user: true,
        san: 'f3',
        uci: 'f2f3',
        best_san: 'e4',
        best_uci: 'e2e4',
        classification: 'mistake',
        eval_before: 40,
        eval_second: -300,
      },
      { ply: 2, color: 'black', san: 'e5', uci: 'e7e5' },
    ],
    moves_san: 'f3 e5',
  },
};
const card = {
  kind: 'mistake_card',
  id: 'chesscom:9/1',
  data: {
    game: 'chesscom:9',
    ply: 1,
    due: '2026-12-11',
    reviews: 1,
    lapses: 0,
    fsrs: {
      stability: 2.3065,
      difficulty: 2.118,
      last_review: '2026-12-09T18:00:00Z',
    },
  },
};
const downloaded = async (): Promise<RecordPage> => ({
  records: [played, card],
  revision: 5,
  more: false,
});
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe('practice on the device', () => {
  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date('2026-12-12T18:00:00Z'),
      // Sync and renaming let the app breathe between games with a timeout.
      doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick', 'setTimeout'],
    });
  });
  afterEach(() => jest.useRealTimers());

  type Send = Parameters<typeof createSavedRecords>[0]['fetchPage'];
  const openApp = (store: RecordStore, fetchPage: Send) => {
    const records = createSavedRecords({ owner: 'a', store, fetchPage });
    return { records, api: createSavedApi(records, () => true) };
  };
  async function practiced() {
    const store = deviceStore();
    await openApp(store, downloaded).records.sync();
    return { store, ...openApp(store, offline) };
  }
  const answer = (
    api: ReturnType<typeof createSavedApi>,
    deck: Awaited<ReturnType<typeof api.deck>>,
    more = {},
  ) =>
    api.answerLine({
      game_id: deck.card?.game_id ?? 0,
      ply: deck.card?.ply ?? 0,
      moves: ['e2e4'],
      line_key: deck.card?.line_key,
      expected_day: deck.server_day,
      hinted: false,
      redo: false,
      seconds: 60,
      ...more,
    });

  test('an answer given offline survives closing the app and is sent once', async () => {
    const { store, api } = await practiced();
    const deck = await api.deck();
    expect(deck).toMatchObject({
      card: { ply: 1, san: 'f3', line: ['e2e4'] },
      lesson: { done: 0, total: 10 },
    });
    const saved = await answer(api, deck);
    // The day shown before the answer is the day the answer saves.
    expect(saved).toMatchObject({
      rating: 'good',
      due: deck.card?.next?.good.due,
    });

    const sent: string[][] = [];
    const reopened = openApp(store, async (since, _, changes) => {
      sent.push(changes.map(({ kind }) => kind).sort());
      return {
        records: changes,
        revision: since + changes.length,
        more: false,
      };
    });
    expect(await reopened.api.deck()).toMatchObject({
      card: null,
      lesson: { done: 1, total: 10 },
      results: [{ mark: 'found' }],
    });
    // Puzzles, which come with the app, fill the rest of the lesson.
    for (let left = 9; left; left--) {
      const { puzzle } = await reopened.api.deck();
      const line = puzzle?.line ?? [];
      const solve = () =>
        reopened.api.puzzleAnswer({
          id: puzzle?.id ?? '',
          moves: line,
          hinted: false,
          redo: false,
        });
      expect(await solve()).toMatchObject({ status: 'solved' });
      // Solving it again is not another answer.
      await solve();
    }
    expect((await reopened.api.deck()).lesson).toEqual({ done: 10, total: 10 });
    expect((await reopened.api.dailyReview()).streak).toMatchObject({
      count: 1,
      safe_today: true,
    });
    await reopened.records.sync();
    await reopened.records.sync();
    expect(sent.at(-1)).toEqual([]);
    expect(sent.flat().filter((kind) => kind === 'card_review')).toHaveLength(
      1,
    );
    expect(
      sent.flat().filter((kind) => kind === 'puzzle_attempt'),
    ).toHaveLength(9);
    expect((await store.open('a')).changes).toEqual([]);
  });

  const solve = async (api: ReturnType<typeof createSavedApi>, deck: Deck) => {
    const { id = '', line = [] } = deck.puzzle ?? {};
    await api.puzzleAnswer({ id, moves: line, hinted: false, redo: false });
  };

  test('Only Lichess leaves your own positions waiting, and Only my games asks them first', async () => {
    const { api } = await practiced();
    await api.setPuzzles?.({ mix: 'lichess' });
    for (let place = 0; place < 10; place++) {
      const deck = await api.deck();
      expect(deck).toMatchObject({
        card: null,
        puzzle: { id: expect.any(String) },
      });
      await solve(api, deck);
    }
    const other = (await practiced()).api;
    await other.setPuzzles?.({ mix: 'games' });
    const deck = await other.deck();
    expect(deck.card).toMatchObject({ san: 'f3', opponent: 'Cy' });
    await answer(other, deck);
    // With no more of yours to ask, Lichess fills the lesson.
    expect((await other.deck()).puzzle).toBeTruthy();
  });

  test('a harder setting serves harder Lichess puzzles, and leaves the mix alone', async () => {
    const { api } = await practiced();
    await api.setPuzzles?.({ mix: 'lichess' });
    const ratings: number[] = [];
    for (const difficulty of [
      'easier',
      'standard',
      'harder',
      'hardest',
    ] as const) {
      expect(await api.setPuzzles?.({ difficulty })).toEqual({
        mix: 'lichess',
        difficulty,
      });
      ratings.push((await api.deck()).puzzle?.rating ?? 0);
    }
    // A new account is taken to be 1200; a pick is within 150 of its target.
    for (const [index, below] of [380, 240, 110, 0].entries())
      expect(Math.abs((ratings[index] ?? 0) - (1200 - below))).toBeLessThan(
        155,
      );
  });

  test('extra practice keeps to a chosen theme, and the daily lesson does not', async () => {
    const { api, records } = await practiced();
    await api.setPuzzles?.({ mix: 'lichess' });
    for (let place = 0; place < 10; place++) await solve(api, await api.deck());
    const themed = await api.extraWatch(undefined, 'skewer');
    expect(themed).toMatchObject({
      mode: 'theme',
      extra: { theme: { name: 'Skewers', left: 'near' } },
    });
    expect(themed.puzzle?.themes).toContain('skewer');
    await solve(api, themed);
    expect((await api.deck(undefined, 'extra')).puzzle?.themes).toContain(
      'skewer',
    );

    // Every skewer near this level tried, then every skewer there is.
    const { puzzles } = await loadPuzzles();
    const tried = (from: number, to: number) =>
      records.change(
        puzzles
          .filter(
            ({ rating, themes }) =>
              themes.includes('skewer') && rating >= from && rating < to,
          )
          .map(({ id }) => ({
            kind: 'puzzle_attempt',
            id: `knightly/${id}`,
            data: {
              source: 'knightly',
              puzzle_id: id,
              attempted_at: '2026-12-01T10:00:00Z',
              success: true,
            },
          })),
      );
    await tried(0, 1900);
    expect((await api.deck(undefined, 'extra')).extra?.theme?.left).toBe('far');
    await tried(1900, 9999);
    const mixed = await api.deck(undefined, 'extra');
    expect(mixed.extra?.theme?.left).toBe('none');
    expect(mixed.puzzle).toBeTruthy();
    // Choosing Automatic goes on with the usual mix.
    expect((await api.extraWatch()).extra?.theme).toBeUndefined();
  });

  test('extra practice keeps to chosen openings, from the side you play', async () => {
    const { api } = await practiced();
    await api.setPuzzles?.({ mix: 'lichess' });
    for (let place = 0; place < 10; place++) await solve(api, await api.deck());
    const one = await api.extraWatch(undefined, 'caro-kann-black');
    expect(one).toMatchObject({
      mode: 'theme',
      puzzle: { color: 'black' },
      extra: {
        theme: { name: 'Caro-Kann Defense', opening: true, left: 'near' },
      },
    });
    const { byId } = await loadPuzzles();
    expect(byId.get(one.puzzle?.id ?? '')?.openings).toContain(
      'caro-kann-black',
    );
    const both = 'london-white,modern-black';
    let deck = await api.extraWatch(undefined, both);
    expect(deck.extra?.theme?.name).toBe('Your openings');
    for (let place = 0; place < 4; place++) {
      const openings = byId.get(deck.puzzle?.id ?? '')?.openings ?? [];
      expect(openings.some((id) => both.split(',').includes(id))).toBe(true);
      await solve(api, deck);
      deck = await api.deck(undefined, 'extra');
    }
  });

  test('positions named by an older version are renamed and keep their schedule', async () => {
    const store = deviceStore();
    const old = {
      ...played,
      data: {
        ...played.data,
        start_fen: '6k1/8/8/8/3n4/8/3Q4/6K1 w - - 0 30',
        moves_san: 'Qc3 Ne2+',
        moves: [
          {
            ply: 1,
            color: 'white',
            is_user: true,
            san: 'Qc3',
            uci: 'd2c3',
            best_san: 'Qxd4',
            best_uci: 'd2d4',
            classification: 'blunder',
            eval_before: 900,
            eval_after: 0,
            eval_second: 300,
            best_line: 'd2d4',
            reply_line: 'd4e2 g1f2 e2c3',
            pattern: 'hangingPiece',
          },
        ],
      },
    };
    await openApp(store, async () => ({
      records: [old, card],
      revision: 5,
      more: false,
    })).records.sync();
    const saved = await store.open('a');
    const [facts] = saved.facts;
    if (!facts) throw new Error('No game was saved.');
    let read = () => {};
    const reading = new Promise<void>((resolve) => {
      read = resolve;
    });
    const reopened = createSavedRecords({
      owner: 'a',
      store: {
        ...store,
        open: async () => ({
          ...saved,
          // As build 78 saved it, before there were sides, moments or stats.
          facts: [
            {
              ...facts,
              version: 2,
              patterns: { 1: 'pin' },
              sides: undefined,
              phases: undefined,
              moments: undefined,
              stats: undefined,
            } as unknown as typeof facts,
          ],
        }),
        game: (owner, id) => reading.then(() => store.game(owner, id)),
      },
      fetchPage: offline,
    });
    const api = createSavedApi(reopened, () => true);
    const renamed = new Promise<void>((resolve) => reopened.subscribe(resolve));
    // Today opens on the old name instead of waiting for every game.
    expect((await api.dailyReview()).lesson.total).toBeGreaterThan(0);
    expect((await reopened.library()).games[0]?.patterns).toEqual({ 1: 'pin' });
    read();
    await renamed;
    // The solution takes the loose knight, so that is what was missed.
    expect((await api.deck()).card).toMatchObject({
      pattern: 'hangingPiece',
      pattern_side: 'missed',
    });
    expect((await reopened.all()).get('mistake_card/chesscom:9/1')).toEqual(
      card,
    );
    // Each device works the name out itself, so no game is sent again.
    const waiting = (await store.open('a')).changes.map(({ kind }) => kind);
    expect(waiting).not.toContain('game');
    expect(waiting).not.toContain('mistake_card');
  });

  test('a good move of yours is asked as "Your move", and playing it again counts once', async () => {
    const store = deviceStore();
    const found = {
      ...played,
      data: {
        ...played.data,
        moves_san: 'e4 e5',
        moves: [
          {
            ...played.data.moves[0],
            san: 'e4',
            uci: 'e2e4',
            classification: 'great',
          },
          played.data.moves[1],
        ],
      },
    };
    const { records, api } = openApp(store, async () => ({
      records: [found],
      revision: 5,
      more: false,
    }));
    await records.sync();
    await api.setPuzzles?.({ mix: 'games' });
    const deck = await api.deck();
    // Without its kind, practice calls it a mistake and asks for another move.
    expect(deck.unannounced_item).toMatchObject({
      san: 'e4',
      unannounced: 'critical',
    });
    const { game_id = 0, ply = 0 } = deck.unannounced_item ?? {};
    const body = { game_id, ply, moves: ['e2e4'], hinted: false };
    expect(await api.unannouncedAnswer(body)).toMatchObject({ correct: true });
    expect((await api.deck()).unannounced_item).toBeFalsy();
  });

  test('a first download opens Today before its games’ mistakes are named', async () => {
    const store = deviceStore();
    const game = {
      ...played.data,
      start_fen: '6k1/8/8/8/3n4/8/3Q4/6K1 w - - 0 30',
      moves_san: 'Qc3 Ne2+',
      moves: [
        {
          ...played.data.moves[0],
          san: 'Qc3',
          uci: 'd2c3',
          best_san: 'Qxd4',
          best_uci: 'd2d4',
          eval_before: 900,
          eval_after: 0,
          eval_second: 300,
          best_line: 'd2d4',
          reply_line: 'd4e2 g1f2 e2c3',
        },
      ],
    };
    const { records, api } = openApp(store, async () => ({
      records: Array.from({ length: 30 }, (_, index) => ({
        kind: 'game',
        id: `chesscom:${100 + index}`,
        data: { ...game, source_id: `${100 + index}` },
      })),
      revision: 30,
      more: false,
    }));
    const moved = jest.spyOn(Chess.prototype, 'move');
    const named = new Promise<void>((resolve) => {
      const stop = records.subscribe(async () => {
        const { games } = await records.library();
        if (games.some(({ patterns }) => patterns[1] !== 'hangingPiece'))
          return;
        stop();
        resolve();
      });
    });
    expect((await api.dailyReview()).lesson.total).toBeGreaterThan(0);
    // Replaying hundreds of games takes a tablet most of a minute.
    expect(moved).not.toHaveBeenCalled();
    moved.mockRestore();
    await named;
    const saved = await store.open('a');
    expect(saved.facts.every(isCurrent)).toBe(true);
  });

  test('only the first answer of the day schedules a position', async () => {
    const { api, records } = await practiced();
    const deck = await api.deck();
    const missed = await answer(api, deck, { moves: ['0000'] });
    expect(missed).toMatchObject({ status: 'shown', rating: 'again' });
    const schedule = (await records.all()).get('mistake_card/chesscom:9/1');
    expect(await answer(api, deck, { seconds: 1 })).toMatchObject({
      correct: true,
      rating: null,
    });
    expect((await records.all()).get('mistake_card/chesscom:9/1')).toEqual(
      schedule,
    );
    expect((await api.deck()).results).toMatchObject([{ mark: 'helped' }]);
  });

  test('an answer keeps its points, a miss solved on a retry earns 20 once, and the total survives a relaunch', async () => {
    const { api, store } = await practiced();
    const deck = await api.deck();
    await answer(api, deck, { moves: ['0000'] });
    expect((await api.dailyReview()).earned?.points).toBe(0);
    await answer(api, deck);
    await answer(api, deck);
    const earned = { points: 20, puzzles: 0, mistakes: 1, sites: {} };
    expect((await api.dailyReview()).earned).toEqual(earned);
    const relaunched = openApp(store, offline).api;
    expect((await relaunched.dailyReview()).earned).toEqual(earned);

    const first = await practiced();
    await answer(first.api, await first.api.deck(), { run: 2 });
    expect((await first.api.dailyReview()).earned?.points).toBe(85);
  });

  test('a puzzle missed, then solved, counts once and stays one first try', async () => {
    const { api, records } = await practiced();
    const { byId } = await loadPuzzles();
    const [id = ''] = byId.keys();
    const puzzle = byId.get(id);
    if (!puzzle) throw new Error('No puzzle');
    const { line } = servedPuzzle(puzzle);
    const solve = (moves: string[]) =>
      api.puzzleAnswer({ id, moves, hinted: false, redo: false, seconds: 8 });
    const solution = line.map((_, index) => line.slice(0, index + 1));
    await solve(['0000']);
    for (const moves of solution) if (moves.length % 2) await solve(moves);
    for (const moves of solution) if (moves.length % 2) await solve(moves);
    expect((await api.dailyReview()).earned).toEqual({
      points: 20,
      puzzles: 1,
      mistakes: 0,
      sites: {},
    });
    expect(puzzleTries(await records.all())).toHaveLength(1);
  });

  test('puzzle totals from chess sites are kept per site and can be removed', async () => {
    const { api, store } = await practiced();
    await api.setSitePuzzles('chesscom', { solved: 3400 });
    await api.setSitePuzzles('lichess', { solved: 1210, handle: 'me' });
    const relaunched = openApp(store, offline).api;
    expect((await relaunched.dailyReview()).earned).toMatchObject({
      points: 0,
      puzzles: 0,
      sites: {
        chesscom: { solved: 3400, on: '2026-12-12' },
        lichess: { solved: 1210, on: '2026-12-12', handle: 'me' },
      },
    });
    await relaunched.setSitePuzzles('chesscom', null);
    expect((await relaunched.settings()).puzzle_sites).toEqual({
      lichess: { solved: 1210, on: '2026-12-12', handle: 'me' },
    });
  });

  test('Lichess results are saved once, inform practice and earn nothing here', async () => {
    const { api, records } = await practiced();
    const result = (id: string, correct: boolean) => ({
      id,
      at: '2026-12-10T18:00:00Z',
      correct,
      rating: 1500,
      themes: ['fork'],
    });
    await api.saveLichessResults([result('a', true), result('b', false)]);
    // Reading them again adds only what is new.
    await api.saveLichessResults([result('a', false), result('c', true)]);
    expect(
      puzzleTries(await records.all()).map(({ id, correct, own, themes }) => ({
        id,
        correct,
        own,
        themes,
      })),
    ).toEqual([
      { id: 'a', correct: true, own: false, themes: ['fork'] },
      { id: 'b', correct: false, own: false, themes: ['fork'] },
      { id: 'c', correct: true, own: false, themes: ['fork'] },
    ]);
    expect((await api.dailyReview()).earned).toMatchObject({
      points: 0,
      puzzles: 0,
    });
  });

  test('a right answer after a hint comes back as if it was missed', async () => {
    const { api } = await practiced();
    const deck = await api.deck();
    expect(await answer(api, deck, { hinted: true })).toMatchObject({
      correct: true,
      rating: 'again',
      due: deck.card?.next?.again.due,
    });
  });

  test('a day keeps its first answers and games, and a coming one what is due', async () => {
    const { api } = await practiced();
    const missed = await api.deck();
    await answer(api, missed, { hinted: true });
    // Solved again without help: still one answer, and still a miss.
    await answer(api, missed, { redo: true });
    await solve(api, await api.deck());
    const due = (await api.deck()).results[0]?.due ?? '';
    jest.setSystemTime(new Date('2026-12-13T18:00:00Z'));
    expect(await api.dayLog?.('2026-12-12')).toMatchObject({
      state: 'none',
      answered: 2,
      right: 1,
      games: 0,
    });
    expect(await api.dayLog?.('2026-12-09')).toMatchObject({
      answered: 0,
      games: 1,
      won: 0,
    });
    expect(due > '2026-12-12').toBe(true);
    expect(await api.dayLog?.(due)).toMatchObject({ due: 1 });
  });

  test('an answer left open past midnight is not saved to the new day', async () => {
    const { api, records } = await practiced();
    const deck = await api.deck();
    jest.setSystemTime(new Date('2026-12-14T18:00:00Z'));
    await expect(answer(api, deck)).rejects.toMatchObject({ status: 409 });
    expect((await records.all()).get('mistake_card/chesscom:9/1')).toEqual(
      card,
    );
  });

  test('an answer given during a sync is kept over the older copy arriving', async () => {
    const store = deviceStore();
    await openApp(store, downloaded).records.sync();
    let arrive = (_: RecordPage) => {};
    const pages = [
      new Promise<RecordPage>((resolve) => {
        arrive = resolve;
      }),
    ];
    const { api, records } = openApp(
      store,
      async (since) =>
        pages.shift() ?? { records: [], revision: since, more: false },
    );
    const syncing = records.sync();
    await settled();
    await answer(api, await api.deck());
    arrive({ records: [card], revision: 6, more: false });
    await syncing;
    expect((await api.deck()).lesson).toEqual({ done: 1, total: 10 });
  });

  test('signing out offline keeps only the answers that were never sent', async () => {
    const { store, api, records } = await practiced();
    await answer(api, await api.deck());
    await records.flush();
    await records.clear();
    const left = await store.open('a');
    expect(left).toMatchObject({ facts: [], records: [], complete: false });
    expect(left.changes.map(({ kind }) => kind)).toContain('card_review');
  });
});

test('a missed day spends a freeze earned by a kept week, then breaks the streak', () => {
  const kept = [1, 2, 3, 4, 5, 6, 7, 9].map((day) => ({
    kind: 'day',
    id: `2026-12-0${day}`,
    data: { goal: true },
  }));
  const days = savedDays(kept);
  expect(streakOf(days, '2026-12-10')).toMatchObject({ count: 8, freezes: 0 });
  expect(streakOf(days, '2026-12-11')).toMatchObject({ count: 0, best: 8 });
});
