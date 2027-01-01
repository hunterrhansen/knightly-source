import { Chess } from 'chess.js';
import { ApiError } from './api/api-error';
import type { SavedGame } from './saved-games';

/** Public games and profiles from Chess.com and Lichess, asked for one at a
 * time as both sites require. Nothing here needs or sees a password.
 * https://www.chess.com/news/view/published-data-api, https://lichess.org/api */

export type Source = 'chesscom' | 'lichess';
export type SiteAccount = {
  source: Source;
  handle: string;
  rating: number | null;
  rating_kind: string | null;
  games: number;
  since: string | null;
};
/** Some of an account's games, oldest first, and where to go on from. */
export type GamesBatch = { games: SavedGame[]; cursor: string; more: boolean };

const CHESSCOM = 'https://api.chess.com/pub/player';
const LICHESS = 'https://lichess.org/api';
export const siteNames = { chesscom: 'Chess.com', lichess: 'Lichess' } as const;
const TIMEOUT_MS = 60_000;
const TRIES = 3;
/** Lichess asks for a full minute's rest after a refusal. */
const REST_MS = { chesscom: 10_000, lichess: 60_000 } as const;
/** Lichess sends about 25 games a second, so a batch takes seconds. */
const LICHESS_BATCH = 100;

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  value && typeof value === 'object' ? (value as Json) : {};
const text = (value: unknown) =>
  typeof value === 'string' && value ? value : undefined;
const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

function rest(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    };
    const stop = () => {
      done();
      reject(new ApiError('cancelled', 'Import stopped.'));
    };
    const timer = setTimeout(() => {
      done();
      resolve();
    }, ms);
    signal.addEventListener('abort', stop);
  });
}

/** A site's answer as text, or undefined when it has no such page. */
export async function get(
  source: Source,
  url: string,
  signal: AbortSignal,
  accept = 'application/json',
  /** A Lichess sign-in, for what only its owner may read. */
  token?: string,
): Promise<string | undefined> {
  const site = siteNames[source];
  for (let attempt = 1; ; attempt++) {
    const call = new AbortController();
    const stop = () => call.abort();
    signal.addEventListener('abort', stop);
    const timer = setTimeout(stop, TIMEOUT_MS);
    try {
      if (signal.aborted) throw new ApiError('cancelled', 'Import stopped.');
      const response = await fetch(url, {
        headers: {
          Accept: accept,
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        signal: call.signal,
      });
      if (response.ok) return await response.text();
      if (response.status === 404 || response.status === 410) return;
      const busy = response.status === 429 || response.status >= 500;
      if (!busy || attempt === TRIES)
        throw new ApiError(
          'server',
          busy
            ? `${site} is busy. Try again in a few minutes.`
            : `${site} refused the request (${response.status}).`,
          response.status,
        );
    } catch (error) {
      if (signal.aborted) throw new ApiError('cancelled', 'Import stopped.');
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        'network',
        `Could not reach ${site}. Check your connection.`,
      );
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
    await rest(REST_MS[source] * attempt, signal);
  }
}
/** Reads what `get` found. An account's games are there even when it has none,
 * so a missing page is a fault, not an empty list. */
export function parse(source: Source, body: string | undefined): Json {
  if (body === undefined)
    throw new ApiError(
      'server',
      `${siteNames[source]} could not find that account’s games. Try again later.`,
      404,
    );
  try {
    return object(JSON.parse(body));
  } catch {
    throw new ApiError(
      'invalid-response',
      `${siteNames[source]} sent something unreadable. Try again later.`,
    );
  }
}

/** The rating in the speed played most. */
function headline(speeds: { kind: string; games: number; rating: number }[]) {
  const [most] = speeds.sort((a, b) => b.games - a.games);
  return {
    rating: most?.rating ?? null,
    rating_kind: most
      ? (most.kind[0] ?? '').toUpperCase() + most.kind.slice(1)
      : null,
  };
}

/** Looks up a public account, or undefined when the site has none. */
export async function findAccount(
  source: Source,
  name: string,
  signal: AbortSignal,
): Promise<SiteAccount | undefined> {
  const read = async (url: string) => {
    const body = await get(source, url, signal);
    return body === undefined ? undefined : parse(source, body);
  };
  const user = encodeURIComponent(name.toLowerCase());
  if (source === 'lichess') {
    const profile = await read(`${LICHESS}/user/${user}`);
    if (!profile || profile.disabled || profile.tosViolation) return;
    const perfs = object(profile.perfs);
    const games = number(object(profile.count).rated) ?? 0;
    const created = number(profile.createdAt);
    return {
      source,
      handle: text(profile.username) ?? name,
      ...headline(
        ['rapid', 'blitz', 'bullet', 'classical', 'correspondence'].flatMap(
          (kind) => {
            const perf = object(perfs[kind]);
            const played = number(perf.games);
            const rating = number(perf.rating);
            return played && rating ? [{ kind, games: played, rating }] : [];
          },
        ),
      ),
      games,
      since:
        created && games ? new Date(created).toISOString().slice(0, 7) : null,
    };
  }
  const profile = await read(`${CHESSCOM}/${user}`);
  if (!profile) return;
  const stats = (await read(`${CHESSCOM}/${user}/stats`)) ?? {};
  const [first] = await months(user, signal);
  const speeds = ['rapid', 'blitz', 'bullet', 'daily'].flatMap((kind) => {
    const { record, last } = object(stats[`chess_${kind}`]);
    const { win, loss, draw } = object(record);
    const games =
      (number(win) ?? 0) + (number(loss) ?? 0) + (number(draw) ?? 0);
    const rating = number(object(last).rating);
    return rating === undefined ? [] : [{ kind, games, rating }];
  });
  return {
    source,
    handle: text(profile.url)?.split('/').at(-1) || name,
    games: speeds.reduce((sum, { games }) => sum + games, 0),
    ...headline(speeds),
    since: first?.replace('/', '-') ?? null,
  };
}

/** The account's ratings now, by speed and for puzzles. Chess.com gives only
 * the highest and lowest puzzle rating. Undefined when it shows none. */
export async function ratingsOf(
  source: Source,
  handle: string,
  signal: AbortSignal,
): Promise<Record<string, number> | undefined> {
  const user = encodeURIComponent(handle.toLowerCase());
  const lichess = source === 'lichess';
  const body = await get(
    source,
    lichess ? `${LICHESS}/user/${user}` : `${CHESSCOM}/${user}/stats`,
    signal,
  );
  if (body === undefined) return;
  const found = parse(source, body);
  const perfs = object(found.perfs);
  const tactics = object(found.tactics);
  const ratings = lichess
    ? ['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'puzzle'].map(
        (kind) => {
          const { games, rating } = object(perfs[kind]);
          // Lichess shows a starting rating before the first game.
          return [kind, number(games) ? number(rating) : undefined] as const;
        },
      )
    : [
        ...['bullet', 'blitz', 'rapid', 'daily'].map(
          (kind) =>
            [
              kind,
              number(object(object(found[`chess_${kind}`]).last).rating),
            ] as const,
        ),
        ['puzzle_highest', number(object(tactics.highest).rating)] as const,
        ['puzzle_lowest', number(object(tactics.lowest).rating)] as const,
      ];
  const known = ratings.flatMap(([kind, rating]) =>
    rating === undefined ? [] : [[kind, rating] as const],
  );
  return known.length ? Object.fromEntries(known) : undefined;
}

/** The months a Chess.com account has games in, as `2026/12`. */
async function months(user: string, signal: AbortSignal): Promise<string[]> {
  const body = await get(
    'chesscom',
    `${CHESSCOM}/${user}/games/archives`,
    signal,
  );
  const { archives } = parse('chesscom', body);
  return (Array.isArray(archives) ? archives : [])
    .flatMap((url) => /\d{4}\/\d{2}$/.exec(String(url))?.[0] ?? [])
    .sort();
}

/** What a PGN says: its headers, moves, and the clock after each move. */
export function readPgn(pgn: string) {
  const headers: Record<string, string> = {};
  for (const [, name, value] of pgn.matchAll(/^\[(\w+) "(.*)"\]\s*$/gm))
    if (name) headers[name] = value ?? '';
  const moves: string[] = [];
  const clocks: (number | undefined)[] = [];
  const body = pgn.replace(/^\[.*\]\s*$/gm, '');
  for (const [, comment, word] of body.matchAll(/\{([^}]*)\}|([^\s{}]+)/g)) {
    if (word) {
      if (/^(\d+\.*|\$\d+|1-0|0-1|1\/2-1\/2|\*)$/.test(word)) continue;
      moves.push(word.replace(/^\d+\.+/, ''));
      continue;
    }
    const time = /\[%clk (\d+):(\d+):([\d.]+)\]/.exec(comment ?? '');
    if (time && moves.length)
      clocks[moves.length - 1] =
        Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]);
  }
  return { headers, moves, clocks };
}

/** The fields both sites give through the PGN, seen from `user`'s side.
 * Undefined for a game that cannot be replayed or is not `user`'s. */
function fromPgn(pgn: string, user: string) {
  const { headers, moves } = readPgn(pgn);
  const start_fen = headers.FEN;
  const sans: string[] = [];
  try {
    const board = new Chess(start_fen);
    for (const move of moves) sans.push(board.move(move).san);
  } catch {
    return;
  }
  const { White: white = '', Black: black = '', Result: result } = headers;
  const mine = [white, black].findIndex(
    (name) => name.toLowerCase() === user.toLowerCase(),
  );
  if (mine < 0) return;
  const elo = [headers.WhiteElo, headers.BlackElo].map(
    (value) => Number(value) || undefined,
  );
  const control = headers.TimeControl;
  const won = { '1-0': 0, '0-1': 1 }[result ?? ''];
  const date = headers.UTCDate ?? headers.Date ?? '';
  return {
    pgn: pgn.trim(),
    played_at: /^\d{4}\.\d\d\.\d\d$/.test(date)
      ? `${date.replaceAll('.', '-')}T${headers.UTCTime ?? '00:00:00'}Z`
      : undefined,
    white,
    black,
    white_elo: elo[0],
    black_elo: elo[1],
    result,
    termination: headers.Termination,
    time_control: control && !'-?'.includes(control) ? control : undefined,
    variant: 'standard',
    eco: headers.ECO === '?' ? undefined : headers.ECO,
    opening: headers.Opening,
    start_fen,
    ply_count: sans.length,
    moves_san: sans.join(' '),
    account: mine ? black : white,
    user_color: mine ? ('black' as const) : ('white' as const),
    user_outcome:
      won === undefined
        ? result === '1/2-1/2'
          ? 'draw'
          : undefined
        : won === mine
          ? 'win'
          : 'loss',
    user_rating: elo[mine],
    opponent: mine ? white : black,
    opponent_rating: elo[1 - mine],
  };
}

/** The opening a Chess.com link names: `…/Pirc-Defense-3.Nc3` is Pirc Defense. */
function openingFrom(url?: string) {
  const [, slug] = /\/openings\/(?:.*\/)?([^/]+)$/.exec(url ?? '') ?? [];
  const [name] = slug?.split(/(?:-|\.\.\.)\d/) ?? [];
  return name?.replaceAll('-', ' ').trim() || undefined;
}
const accuracies = (
  color: 'white' | 'black',
  { white, black }: { white?: number; black?: number },
) => ({
  user_accuracy: color === 'white' ? white : black,
  opponent_accuracy: color === 'white' ? black : white,
});

/** A Chess.com game as saved, or undefined for a variant or an unreadable one. */
function chesscomGame(data: Json, user: string): SavedGame | undefined {
  const { pgn, ...raw } = data;
  const url = text(data.url);
  const source_id = text(data.uuid) ?? url?.split('/').at(-1);
  const parsed =
    data.rules === 'chess' && text(pgn) && fromPgn(String(pgn), user);
  if (!parsed || !source_id) return;
  const { white, black } = object(data.accuracies);
  return {
    ...parsed,
    source: 'chesscom',
    source_id,
    url,
    speed: text(data.time_class),
    rated: data.rated === true,
    opening: openingFrom(text(data.eco)),
    ...accuracies(parsed.user_color, {
      white: number(white),
      black: number(black),
    }),
    raw: JSON.stringify(raw),
  };
}

/** A Lichess game as saved, or undefined for a variant or an unreadable one. */
function lichessGame(data: Json, user: string): SavedGame | undefined {
  const { pgn, ...raw } = data;
  const id = text(data.id);
  const created = number(data.createdAt);
  const parsed =
    data.variant === 'standard' && text(pgn) && fromPgn(String(pgn), user);
  if (!parsed || !id || !created) return;
  const accuracy = (color: string) =>
    number(object(object(object(data.players)[color]).analysis).accuracy);
  return {
    ...parsed,
    source: 'lichess',
    source_id: id,
    url: `https://lichess.org/${id}`,
    played_at: new Date(created).toISOString().replace(/\.\d+/, ''),
    speed: text(data.speed),
    rated: data.rated === true,
    termination: text(data.status) ?? parsed.termination,
    opening: text(object(data.opening).name) ?? parsed.opening,
    ...accuracies(parsed.user_color, {
      white: accuracy('white'),
      black: accuracy('black'),
    }),
    raw: JSON.stringify(raw),
  };
}

/** Where an import of the games since `from` starts. */
export const cursorAt = (source: Source, from: Date) =>
  source === 'chesscom'
    ? from.toISOString().slice(0, 7).replace('-', '/')
    : `${from.getTime()}`;

/** The account's games from `cursor` on, a batch at a time, oldest first. The
 * newest Chess.com month is read again each time, because it keeps growing. */
export async function* gamesSince(
  source: Source,
  handle: string,
  cursor: string,
  signal: AbortSignal,
): AsyncGenerator<GamesBatch> {
  const user = encodeURIComponent(handle.toLowerCase());
  const keep = (list: unknown[], read: typeof chesscomGame) =>
    list.flatMap((game) => read(object(game), handle) ?? []);
  if (source === 'chesscom') {
    const left = (await months(user, signal)).filter(
      (month) => month >= cursor,
    );
    for (const [index, month] of left.entries()) {
      const body = await get(
        source,
        `${CHESSCOM}/${user}/games/${month}`,
        signal,
      );
      const { games } = parse(source, body);
      yield {
        games: keep(Array.isArray(games) ? games : [], chesscomGame),
        cursor: month,
        more: index < left.length - 1,
      };
    }
    return;
  }
  let since = Number(cursor);
  for (let more = true; more; ) {
    const body = await get(
      source,
      `${LICHESS}/games/user/${user}?since=${since}&max=${LICHESS_BATCH}` +
        '&sort=dateAsc&pgnInJson=true&clocks=true&opening=true&accuracy=true',
      signal,
      'application/x-ndjson',
    );
    if (body === undefined) parse(source, body);
    const list = (body ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => parse(source, line));
    const last = number(list.at(-1)?.createdAt);
    more = list.length === LICHESS_BATCH && last !== undefined;
    // Games from the same millisecond are read again rather than missed.
    since = last === undefined ? since : Math.max(last, since + (more ? 1 : 0));
    yield { games: keep(list, lichessGame), cursor: `${since}`, more };
  }
}
