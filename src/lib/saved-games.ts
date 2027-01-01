import { Chess } from 'chess.js';
import {
  type MistakeCause,
  mistakeCause,
  mistakePrinciple,
} from '../chess/mistake-cause';
import { mistakeLayers } from '../chess/mistake-layers';
import { mistakeName, type TacticSide } from '../chess/tactics';
import { winPct } from '../chess/win-pct';
import type { GameSummary, GamesPage } from './api/import-contract';
import type { GameFilters } from './api/progress-contract';
import type { SavedRecord } from './api/record-sync';
import type { GameDetail } from './api/review-contract';
import { type GameStats, gameStats } from './game-stats';
import { mistakeTactic } from './mistake-tactic';
import type { SavedGame, SavedMove } from './saved-game-types';

/** The games list and a game's detail, worked out from the account's saved
 * records. The rules are the retained backend's (game_facts.py, watch.py). */

export type { SavedGame, SavedMove };

/** Raised when a rule here changes, so saved games are worked out again. */
const FACTS_VERSION = 4;
/** What the games list needs from a game, kept beside it so opening the list
 * never reads every move. */
export type Moment = 'critical' | 'calm';
export type GameFacts = {
  version: number;
  key: string;
  id: number;
  source: string;
  opponent: string | null;
  opponent_rating: number | null;
  played_at: string | null;
  speed: string | null;
  rated: boolean;
  time_control: string | null;
  color: SavedMove['color'] | null;
  outcome: string | null;
  eco: string | null;
  opening: string | null;
  analysed: boolean;
  accuracy: number | null;
  blunders: number;
  was_winning: boolean;
  was_lost: boolean;
  unpunished: boolean;
  /** Your moves that make a practice card, made yet or not. */
  mistakes: number[];
  /** Each of your moves' tactic, by ply, when it has one. */
  patterns: Record<number, string>;
  /** Whether you missed that tactic or allowed it. */
  sides: Record<number, TacticSide>;
  /** The part of the game each named tactic came in. */
  phases: Record<number, string>;
  /** Moves to ask about with no sign whether there is anything to find: ones
   * where you found the only good move, and quiet ones. */
  moments: Record<Moment, number[]>;
  /** Your mistakes, and the win chance each lost: what practice leans toward. */
  slips: {
    ply: number;
    kind: string;
    layer: string | null;
    lost: number;
  }[];
  /** Clear chances for each tactic: how many you found, of how many. */
  chances: Record<string, [found: number, all: number]>;
  /** What Progress counts. */
  stats: GameStats;
};
export const isCurrent = (facts: GameFacts) => facts.version === FACTS_VERSION;
/** Facts from any version, for screens to show until they are worked out
 * again. What an older one did not count reads as nothing found yet. */
export const readable = (facts: GameFacts): GameFacts =>
  isCurrent(facts)
    ? facts
    : {
        ...facts,
        sides: facts.sides ?? {},
        phases: facts.phases ?? {},
        moments: facts.moments ?? { critical: [], calm: [] },
        stats: facts.stats ?? gameStats({} as SavedGame, () => []),
      };

const BLUNDER_DROP = 20;
const WINNING_PCT = 80;
const LOST_PCT = 20;
const CARD_GAP = 5;
const MATE_BAR = 9800;
const PAGE_SIZE = 50;
const WEEK_DAYS = 7;
/** Days a card must hold before its move has stopped slipping. */
export const STOPPED_DAYS = 11;
const DAY_MS = 86_400_000;
const sound = ['brilliant', 'great', 'best', 'excellent', 'good'];
const foundBest = ['best', 'great', 'brilliant'];
const quiet = ['best', 'excellent', 'good'];
const slipped = ['mistake', 'miss', 'blunder'];
/** Labels that name no tactic, so no puzzle can stand in for the position. */
export const nameless = ['other', 'pending', 'positional'];

export const gameKey = (game: Pick<SavedGame, 'source' | 'source_id'>) =>
  `${game.source}:${game.source_id}`;

/** The tactic a mistake's solution plays, when it plays one: not one the
 * solution only avoids. */
export const playedTactic = ({ patterns, sides }: GameFacts, ply: number) =>
  sides[ply] === 'missed' ? patterns[ply] : undefined;

/** A record key as the whole number that routes and responses use for a game:
 * the same on every device, without the old server's row numbers. */
export function gameId(key: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < key.length; i++) {
    const code = key.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909);
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0) + 1;
}

const lost = (move: SavedMove) =>
  (move.win_pct_before ?? 0) - (move.win_pct_after ?? move.win_pct_before ?? 0);

/** Whether the best move was clearly better than the engine's second choice;
 * undefined when nothing was second. */
function standsOut(move: SavedMove): boolean | undefined {
  if (
    !move.is_user ||
    !move.best_uci ||
    move.eval_before === undefined ||
    move.eval_second === undefined
  )
    return;
  const sign = move.color === 'white' ? 1 : -1;
  const best = sign * move.eval_before;
  const second = sign * move.eval_second;
  // Win chance saturates, so a mate beside a winning move is compared apart.
  if (best > MATE_BAR) return second <= MATE_BAR;
  return winPct(best) - winPct(second) >= CARD_GAP;
}

const isClass = (move: SavedMove, classes: readonly string[]) =>
  classes.includes(move.classification ?? '');
/** Whether a move of yours makes a card: a mistake with one clear answer. */
const makesCard = (move: SavedMove) =>
  isClass(move, slipped) && !!standsOut(move);
/** Whether any safe move was fine: past the opening, with no mate about. */
const isCalm = (move: SavedMove) =>
  standsOut(move) === false &&
  isClass(move, quiet) &&
  move.phase !== 'opening' &&
  (move.color === 'white' ? 1 : -1) * (move.eval_before ?? 0) <= MATE_BAR;

/** A large download's facts, until each is worked out in full. Replaying a game
 * takes a tablet about a twentieth of a second, too long for hundreds at once;
 * this leaves out only what needs the board. */
export const quickFacts = (game: SavedGame): GameFacts => ({
  ...factsOf(game, () => []),
  version: 0,
});
export function gameFacts(game: SavedGame): GameFacts {
  let known: string[] | undefined;
  return factsOf(game, () => {
    known ??= positionsBefore(game);
    return known;
  });
}
function factsOf(game: SavedGame, positions: () => string[]): GameFacts {
  const moves = game.moves ?? [];
  const mine = moves.filter((move) => move.is_user);
  const chances = mine.flatMap((move) => move.win_pct_after ?? []);
  const key = gameKey(game);
  const found: GameFacts['chances'] = {};
  for (const { chance_motif: motif, chance_found } of mine) {
    if (!motif || nameless.includes(motif)) continue;
    const [taken, all] = found[motif] ?? [0, 0];
    found[motif] = [taken + (chance_found ? 1 : 0), all + 1];
  }
  const wrong = mine.filter((move) => isClass(move, slipped) || move.pattern);
  const fens = wrong.length ? positions() : [];
  const tactics = wrong.map((move) => {
    const fen = fens[move.ply - 1];
    return {
      move,
      ...(fen
        ? mistakeTactic(move, fen)
        : { pattern: move.pattern ?? 'other', side: undefined }),
    };
  });
  return {
    version: FACTS_VERSION,
    key,
    id: gameId(key),
    source: game.source,
    opponent: game.opponent ?? null,
    opponent_rating: game.opponent_rating ?? null,
    played_at: game.played_at ?? null,
    speed: game.speed ?? null,
    rated: !!game.rated,
    time_control: game.time_control ?? null,
    color: game.user_color ?? null,
    outcome: game.user_outcome ?? null,
    eco: game.eco ?? null,
    opening: game.opening || null,
    analysed: !!game.analysis,
    accuracy: game.analysis?.user_accuracy ?? game.user_accuracy ?? null,
    blunders: mine.filter((move) => lost(move) >= BLUNDER_DROP).length,
    was_winning: chances.some((chance) => chance >= WINNING_PCT),
    was_lost: chances.some((chance) => chance <= LOST_PCT),
    unpunished: moves.some((move, index) => {
      const reply = moves[index + 1];
      return (
        !move.is_user &&
        lost(move) >= BLUNDER_DROP &&
        !!reply?.is_user &&
        !sound.includes(reply.classification ?? '')
      );
    }),
    mistakes: mine.filter(makesCard).map((move) => move.ply),
    patterns: Object.fromEntries(
      tactics.map(({ move, pattern }) => [move.ply, pattern]),
    ),
    sides: Object.fromEntries(
      tactics.flatMap(({ move, side }) => (side ? [[move.ply, side]] : [])),
    ),
    phases: Object.fromEntries(
      tactics.flatMap(({ move, pattern }) =>
        move.phase && !nameless.includes(pattern)
          ? [[move.ply, move.phase]]
          : [],
      ),
    ),
    moments: {
      critical: mine
        .filter((move) => isClass(move, foundBest) && standsOut(move))
        .map((move) => move.ply),
      calm: mine.filter(isCalm).map((move) => move.ply),
    },
    slips: mine
      .filter((move) => slipped.includes(move.classification ?? ''))
      .map((move) => ({
        ply: move.ply,
        kind: move.classification ?? '',
        layer: move.layer ?? null,
        lost: Math.max(
          0,
          (move.win_pct_before ?? 0) - (move.win_pct_after ?? 0),
        ),
      })),
    chances: found,
    stats: gameStats(game, positions),
  };
}

type CardState = 'on_watch' | 'held' | 'stopped';
type Card = {
  ply: number;
  state: CardState;
  due: string | null;
  held: number;
};
type Review = { reviewed_at: string; marks: GameDetail['review_marks'] };
type Text = Record<string, string | undefined>;

/** An account's saved records, arranged for the games screens. */
export type Library = {
  games: GameFacts[];
  byId: Map<number, GameFacts>;
  accounts: { source: string; handle: string }[];
  avatars: Map<string, string>;
  reviews: Map<string, Review>;
  /** Practice cards shown on a game, in move order; hidden ones are apart. */
  cards: Map<string, Card[]>;
  hidden: Map<string, Set<number>>;
};

const eventNumber = (id: string) => Number(id.split(':')[2]) || 0;
export function parsed(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export function buildLibrary(
  games: Iterable<GameFacts>,
  records: Iterable<SavedRecord>,
): Library {
  const library: Library = {
    games: [...games].sort(
      (a, b) =>
        (b.played_at ?? '').localeCompare(a.played_at ?? '') || a.id - b.id,
    ),
    byId: new Map(),
    accounts: [],
    avatars: new Map(),
    reviews: new Map(),
    cards: new Map(),
    hidden: new Map(),
  };
  for (const game of library.games) library.byId.set(game.id, game);
  const cards = new Map<string, Map<number, SavedRecord['data']>>();
  const answers = new Map<
    string,
    { at: string; order: number; correct: boolean }[]
  >();
  const solved = new Set<string>();
  for (const { kind, id, data } of records) {
    const text = data as Text;
    if (kind === 'account' && text.source && text.handle && !text.removed_at)
      library.accounts.push({ source: text.source, handle: text.handle });
    else if (kind === 'player' && text.avatar_url)
      library.avatars.set(id.toLowerCase(), text.avatar_url);
    else if (kind === 'game_review' && text.game && text.reviewed_at) {
      const last = library.reviews.get(text.game);
      if (!last || text.reviewed_at > last.reviewed_at)
        library.reviews.set(text.game, {
          reviewed_at: text.reviewed_at,
          marks: (parsed(data.marks) ?? []) as Review['marks'],
        });
    } else if (kind === 'mistake_card' && text.game) {
      const game = cards.get(text.game) ?? new Map();
      cards.set(text.game, game.set(Number(data.ply), data));
    } else if (kind === 'card_review' && data.rating) {
      const card = `${data.game}/${data.ply}`;
      const list = answers.get(card) ?? [];
      list.push({
        at: text.reviewed_at ?? '',
        order: eventNumber(id),
        correct: !!data.correct,
      });
      answers.set(card, list);
    } else if (kind === 'puzzle_attempt' && data.family_game && data.success)
      solved.add(`${data.family_game}/${data.family_ply}`);
  }
  library.accounts.sort((a, b) =>
    `${a.source}:${a.handle}`.localeCompare(`${b.source}:${b.handle}`),
  );
  for (const list of answers.values())
    list.sort((a, b) => b.at.localeCompare(a.at) || b.order - a.order);
  for (const game of library.games) {
    const saved = cards.get(game.key);
    const hidden = new Set<number>();
    const shown: Card[] = [];
    for (const ply of new Set([...(saved?.keys() ?? []), ...game.mistakes])) {
      const card = saved?.get(ply);
      if (card?.suspended_at) {
        hidden.add(ply);
        continue;
      }
      const key = `${game.key}/${ply}`;
      const history = answers.get(key) ?? [];
      const miss = history.findIndex((answer) => !answer.correct);
      const pattern = game.patterns[ply];
      const memory = parsed(card?.fsrs) as
        | { stability?: number | null }
        | undefined;
      const stopped =
        (memory?.stability ?? 0) >= STOPPED_DAYS &&
        (!pattern || nameless.includes(pattern) || solved.has(key));
      shown.push({
        ply,
        state: stopped
          ? 'stopped'
          : !card?.reviews || history[0]?.correct === false
            ? 'on_watch'
            : 'held',
        due: (card?.due as string | undefined) ?? null,
        held: miss < 0 ? history.length : miss,
      });
    }
    library.cards.set(
      game.key,
      shown.sort((a, b) => a.ply - b.ply),
    );
    library.hidden.set(game.key, hidden);
  }
  return library;
}

type Slips = Record<CardState, number>;
const noSlips = (): Slips => ({ on_watch: 0, held: 0, stopped: 0 });
function slipsOf(library: Library, game: GameFacts): Slips | null {
  if (!game.analysed) return null;
  const counts = noSlips();
  for (const card of library.cards.get(game.key) ?? []) counts[card.state]++;
  return counts;
}
const total = (slips: Slips) => slips.on_watch + slips.held + slips.stopped;

const avatarOf = (
  library: Library,
  source: string,
  handle: string | null | undefined,
) =>
  (handle && library.avatars.get(`${source}:${handle.toLowerCase()}`)) || null;

function summary(library: Library, game: GameFacts): GameSummary {
  return {
    id: game.id,
    opponent: game.opponent,
    opponent_rating: game.opponent_rating,
    opponent_avatar: avatarOf(library, game.source, game.opponent),
    played_at: game.played_at,
    speed: game.speed,
    time_control: game.time_control,
    color: game.color,
    outcome: game.outcome,
    eco: game.eco,
    opening: game.opening,
    analysed: game.analysed,
    accuracy: game.accuracy,
    reviewed_at: library.reviews.get(game.key)?.reviewed_at ?? null,
  };
}

const kpis: Record<
  NonNullable<GameFilters['kpi']>,
  (game: GameFacts) => boolean
> = {
  blunders: (game) => game.analysed && game.blunders > 0,
  thrown: (game) => game.was_winning && game.outcome === 'loss',
  unpunished: (game) => game.analysed && game.unpunished,
  comebacks: (game) => game.was_lost && game.outcome !== 'loss',
};

/** The moment `days` before `now`, as records write times. */
const daysAgo = (now: Date, days: number) =>
  new Date(now.getTime() - days * DAY_MS).toISOString().replace(/\.\d+/, '');

export function listGames(
  library: Library,
  page: number,
  filters: GameFilters,
  now = new Date(),
): GamesPage {
  const since = (days: number) => {
    const start = daysAgo(now, days);
    return (game: GameFacts) => (game.played_at ?? '') >= start;
  };
  const q = filters.q?.toLowerCase();
  const recent =
    filters.range && filters.range !== 'all'
      ? since(filters.range === '30d' ? 30 : 90)
      : undefined;
  const all =
    filters.rated === 'all' ||
    (filters.rated === undefined && !Object.keys(filters).length);
  let games = library.games.filter(
    (game) =>
      (all || game.rated) &&
      (!q ||
        [game.opponent, game.opening, game.eco].some((value) =>
          value?.toLowerCase().includes(q),
        )) &&
      (!filters.speed || game.speed === filters.speed) &&
      (!filters.color || game.color === filters.color) &&
      (!recent || recent(game)) &&
      (!filters.kpi || kpis[filters.kpi](game)) &&
      (!filters.result || game.outcome === filters.result),
  );
  const isReviewed = (game: GameFacts) => library.reviews.has(game.key);
  const needsReview = (game: GameFacts) =>
    game.analysed && !!game.color && !isReviewed(game);
  const toReview = games.filter(needsReview);
  const review_counts = {
    all: games.length,
    to_review: toReview.length,
    reviewed: games.filter(isReviewed).length,
  };
  if (filters.review_status === 'to_review') games = toReview;
  if (filters.review_status === 'reviewed') games = games.filter(isReviewed);
  if (filters.slips)
    games = games.filter((game) => {
      const slips = slipsOf(library, game);
      return slips && total(slips) > 0 === (filters.slips === 'slipped');
    });
  const week = library.games.filter(since(WEEK_DAYS));
  const slips = noSlips();
  for (const game of week) {
    const counts = slipsOf(library, game) ?? noSlips();
    slips.on_watch += counts.on_watch;
    slips.held += counts.held;
    slips.stopped += counts.stopped;
  }
  return {
    total: games.length,
    page,
    page_size: PAGE_SIZE,
    games: games
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map((game) => ({
        ...summary(library, game),
        slips: slipsOf(library, game),
      })),
    review_counts,
    next_review: toReview[0] ? summary(library, toReview[0]) : null,
    week: {
      games: week.length,
      analysed: week.filter((game) => game.analysed).length,
      slipped: total(slips),
      ...slips,
    },
  };
}

/** The position each move was played from, up to one that cannot be read. */
export function positionsBefore(
  game: Pick<SavedGame, 'start_fen' | 'moves_san'>,
): string[] {
  const board = new Chess(game.start_fen);
  const fens: string[] = [];
  for (const san of game.moves_san?.split(' ').filter(Boolean) ?? []) {
    fens.push(board.fen());
    try {
      board.move(san);
    } catch {
      break;
    }
  }
  return fens;
}

const causeLabels: Text = {
  missedThreat: 'Missed threat',
  backRank: 'Back-rank threat',
  loosePiece: 'Loose piece',
};
/** A move's name: what caused the mistake, else its tactic, else its number. */
const moveLabel = (
  { patterns, sides }: GameFacts,
  ply: number,
  move: SavedMove | undefined,
  cause: MistakeCause | null | undefined,
) =>
  causeLabels[cause?.cause_kind ?? ''] ??
  mistakeName(patterns[ply], sides[ply]) ??
  (move?.move_number ? `Your move ${move.move_number}` : 'Your move');

/** How a move of yours is shown on its own, away from its game. */
export function moveCards(
  facts: GameFacts,
  game: SavedGame,
  plies: Iterable<number>,
) {
  const fens = positionsBefore(game);
  return new Map(
    [...plies].flatMap((ply) => {
      const move = game.moves?.[ply - 1];
      if (!move) return [];
      const fen = fens[ply - 1] ?? null;
      const cause =
        fen && mistakeCause(fen, move.uci, move.layer, move.cause_facts);
      const { san, color } = move;
      const label = moveLabel(facts, ply, move, cause || null);
      const opponent = game.opponent ?? null;
      return [[ply, { san, label, opponent, color, fen }] as const];
    }),
  );
}

export function gameDetail(
  library: Library,
  facts: GameFacts,
  game: SavedGame,
): GameDetail {
  const moves = game.moves ?? [];
  const fens = moves.some((move) => move.cause_facts)
    ? positionsBefore(game)
    : [];
  const cards = library.cards.get(facts.key) ?? [];
  const review = library.reviews.get(facts.key);
  const plies = moves.map((move): GameDetail['plies'][number] => {
    const layer = mistakeLayers.find((name) => name === move.layer) ?? null;
    const fen = fens[move.ply - 1];
    const cause =
      fen && move.is_user
        ? mistakeCause(fen, move.uci, layer, move.cause_facts)
        : null;
    return {
      ply: move.ply,
      color: move.color,
      san: move.san,
      uci: move.uci,
      classification: move.classification ?? null,
      best_san: move.best_san ?? null,
      best_uci: move.best_uci ?? null,
      win_pct_before: move.win_pct_before ?? null,
      win_pct_after: move.win_pct_after ?? null,
      eval_after: move.eval_after ?? null,
      mate_after: move.mate_after ?? null,
      clock_left: move.clock_left ?? null,
      layer,
      time_trouble: move.time_trouble ?? null,
      cause,
      principle: mistakePrinciple(layer, cause?.cause_kind),
    };
  });
  return {
    id: facts.id,
    white: game.white,
    black: game.black,
    white_elo: game.white_elo ?? null,
    black_elo: game.black_elo ?? null,
    color: facts.color,
    outcome: facts.outcome,
    time_control: facts.time_control,
    url: game.url ?? null,
    analysed: facts.analysed,
    start_fen: game.start_fen ?? null,
    san: game.moves_san?.split(' ').filter(Boolean) ?? [],
    reviewed_at: review?.reviewed_at ?? null,
    review_marks: review?.marks ?? [],
    accuracy: facts.accuracy,
    engine_accuracy: game.analysis?.user_accuracy ?? null,
    opponent_accuracy: game.analysis?.opponent_accuracy ?? null,
    user_avatar: avatarOf(library, game.source, game.account),
    opponent_avatar: avatarOf(library, game.source, game.opponent),
    deck_plies: cards.map((card) => card.ply),
    deck_cards: cards.map((card) => {
      const move = moves[card.ply - 1];
      const cause = plies[card.ply - 1]?.cause;
      return {
        ply: card.ply,
        state: card.state,
        due: card.due,
        label: moveLabel(facts, card.ply, move, cause),
        reason: cause?.cause_text ?? null,
        held: card.held,
      };
    }),
    plies,
  };
}
