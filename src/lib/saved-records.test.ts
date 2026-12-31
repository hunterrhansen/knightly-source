import type { RecordPage } from './api/record-sync';
import { createSavedApi } from './api/saved-api';
import type { RecordStore } from './record-store-types';
import { savedDays, streakOf } from './saved-days';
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
      doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'],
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
    const reopened = createSavedRecords({
      owner: 'a',
      store: {
        ...store,
        open: async () => ({
          ...saved,
          facts: [{ ...facts, version: 3, patterns: { 1: 'pin' }, sides: {} }],
        }),
      },
      fetchPage: offline,
    });
    const api = createSavedApi(reopened, () => true);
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

  test('a right answer after a hint comes back as if it was missed', async () => {
    const { api } = await practiced();
    const deck = await api.deck();
    expect(await answer(api, deck, { hinted: true })).toMatchObject({
      correct: true,
      rating: 'again',
      due: deck.card?.next?.again.due,
    });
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
