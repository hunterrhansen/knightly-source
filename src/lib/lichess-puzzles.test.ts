import { countLichessPuzzles } from './lichess-puzzles';

const code = { code: 'c', verifier: 'v', redirectUri: 'app://lichess' };
/** Lichess, with an account's puzzle activity, newest first. */
function lichess(activity: { id: string; win: boolean; date: number }[]) {
  const calls: { url: string; method: string; auth?: string }[] = [];
  global.fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
    const { method = 'GET', headers } = init;
    const auth = (headers as Record<string, string>)?.Authorization;
    calls.push({ url, method, auth });
    if (method === 'POST')
      return {
        ok: true,
        status: 200,
        json: async () => ({ access_token: 't' }),
      };
    if (url.endsWith('/account'))
      return { ok: true, status: 200, text: async () => '{"username":"Me"}' };
    const query = new URL(url).searchParams;
    const before = Number(query.get('before') ?? Number.POSITIVE_INFINITY);
    const page = activity
      .filter(({ date }) => date < before)
      .slice(0, Number(query.get('max')));
    const lines = page.map(({ id, win, date }) =>
      JSON.stringify({
        date,
        win,
        puzzle: { id, rating: 1500, themes: ['fork'] },
      }),
    );
    return { ok: true, status: 200, text: async () => lines.join('\n') };
  }) as unknown as typeof fetch;
  return calls;
}

test('counts each solved puzzle once across pages, then gives the access back', async () => {
  const activity = Array.from({ length: 1200 }, (_, index) => ({
    id: `p${index}`,
    win: index % 3 !== 0,
    date: 2_000_000 - index,
  }));
  // Solved again long after the first time.
  activity.push({ id: 'p1', win: true, date: 1 });
  const calls = lichess(activity);
  const counted = await countLichessPuzzles(
    code,
    new AbortController().signal,
    jest.fn(),
  );
  expect(counted).toMatchObject({ solved: 800, handle: 'Me' });
  // The newest result of each puzzle, solved or not.
  expect(counted.results).toHaveLength(1200);
  expect(counted.results.slice(0, 2)).toMatchObject([
    { id: 'p0', correct: false, rating: 1500, themes: ['fork'] },
    { id: 'p1', correct: true, at: '1970-01-01T00:33:19Z' },
  ]);
  expect(calls.at(-1)).toMatchObject({ method: 'DELETE', auth: 'Bearer t' });
});

test('stopping part-way gives no count and still gives the access back', async () => {
  const calls = lichess(
    Array.from({ length: 600 }, (_, index) => ({
      id: `p${index}`,
      win: true,
      date: 2000 - index,
    })),
  );
  const stop = new AbortController();
  await expect(
    countLichessPuzzles(code, stop.signal, () => stop.abort()),
  ).rejects.toMatchObject({ kind: 'cancelled' });
  expect(calls.at(-1)).toMatchObject({ method: 'DELETE', auth: 'Bearer t' });
});
