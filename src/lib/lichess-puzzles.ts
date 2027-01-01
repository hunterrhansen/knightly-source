import { ApiError } from './api/api-error';
import { get, parse } from './chess-sites';
import { stamp } from './saved-days';

/** The puzzles you tried on Lichess, and how many you solved. Only the account's owner can read
 * that, so it takes a Lichess sign-in allowed to read puzzle activity and
 * nothing else. The access is given back once they are read and is never saved. https://lichess.org/api#tag/Puzzles */

export const LICHESS_CLIENT = 'knightlychess.app';
const TOKEN = 'https://lichess.org/api/token';
const API = 'https://lichess.org/api';
/** Small enough to arrive before a request times out. */
const PAGE = 500;
const TIMEOUT_MS = 60_000;
/** Only the newest results are kept: older ones say little about you now, and
 * every device downloads them. */
const MAX_KEPT = 5000;

/** What Lichess hands back after you allow access; it works once. */
export type LichessCode = {
  code: string;
  verifier: string;
  redirectUri: string;
};

/** One puzzle's result. Its position and solution are public, by its ID. */
export type LichessResult = {
  id: string;
  at: string;
  correct: boolean;
  rating: number | null;
  themes: string[];
};
function resultOf(line: Record<string, unknown>): LichessResult[] {
  const { id, rating, themes } = (line.puzzle ?? {}) as Record<string, unknown>;
  const at = new Date(Number(line.date));
  if (typeof id !== 'string' || !id || Number.isNaN(at.getTime())) return [];
  return [
    {
      id,
      at: stamp(at),
      correct: line.win === true,
      rating: typeof rating === 'number' ? rating : null,
      themes: Array.isArray(themes) ? themes.map(String) : [],
    },
  ];
}

async function accessFor(
  { code, verifier, redirectUri }: LichessCode,
  signal: AbortSignal,
) {
  const call = new AbortController();
  const stop = () => call.abort();
  signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, TIMEOUT_MS);
  try {
    const response = await fetch(TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: redirectUri,
        client_id: LICHESS_CLIENT,
      }).toString(),
      signal: call.signal,
    });
    const token = response.ok && (await response.json()).access_token;
    if (typeof token === 'string' && token) return token;
  } catch {
    throw signal.aborted
      ? new ApiError('cancelled', 'Counting stopped.')
      : new ApiError(
          'network',
          'Could not reach Lichess. Check your connection.',
        );
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
  throw new ApiError('server', 'Lichess sign-in did not finish. Try again.');
}

export async function countLichessPuzzles(
  code: LichessCode,
  signal: AbortSignal,
  onProgress: (solved: number) => void,
) {
  const token = await accessFor(code, signal);
  try {
    const account = parse(
      'lichess',
      await get('lichess', `${API}/account`, signal, undefined, token),
    );
    // One puzzle can be there twice when it was played again.
    const solved = new Set<string>();
    const results = new Map<string, LichessResult>();
    for (let before = Number.POSITIVE_INFINITY; ; ) {
      const from = Number.isFinite(before) ? `&before=${before}` : '';
      const body = await get(
        'lichess',
        `${API}/puzzle/activity?max=${PAGE}${from}`,
        signal,
        'application/x-ndjson',
        token,
      );
      if (body === undefined) parse('lichess', body);
      const list = (body ?? '')
        .split('\n')
        .filter(Boolean)
        .map((line) => parse('lichess', line));
      for (const result of list.flatMap(resultOf)) {
        if (result.correct) solved.add(result.id);
        if (!results.has(result.id) && results.size < MAX_KEPT)
          results.set(result.id, result);
      }
      onProgress(solved.size);
      const last = Number(list.at(-1)?.date);
      // Newest first, so the next page is from before this one's last.
      if (list.length < PAGE || !(last < before)) break;
      before = last;
    }
    return {
      solved: solved.size,
      handle: String(account.username ?? ''),
      results: [...results.values()],
    };
  } finally {
    void fetch(TOKEN, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
}
