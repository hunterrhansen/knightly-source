import type { z } from 'zod';
import type {
  GameTrend,
  Overview,
  ProgressRange,
  patternsSchema,
  SkillAxisKey,
  TrendSkillKey,
} from './api/progress-contract';
import type { SavedRecord } from './api/record-sync';
import { type phases, tactics } from './game-stats';
import { addDays, localDay, stamp } from './saved-days';
import {
  type GameFacts,
  type Library,
  nameless,
  parsed,
  playedTactic,
} from './saved-games';
import { PUZZLE_RETRY } from './saved-points';
import { memoryOf, type Practice, positionKey } from './saved-practice';

/** Progress, worked out from the account's saved records. The rules are the
 * retained backend's (routes/progress.py and what it calls). */

type Records = ReadonlyMap<string, SavedRecord>;
type Kpis = Overview['kpis'];
type Axis = NonNullable<Overview['skill_shape']>['axes'][number];
type Sample = Omit<Axis, 'key' | 'previous'>;
type Rate = { attempts: number; first_try: number };
type Period = { start: string | null; end: string; previous: string | null };

const RANGE_DAYS = { '30d': 30, '90d': 90, all: null };
const DAY_MS = 86_400_000;
/** Fewer games than this are too few to score or compare. */
const MIN_GAMES = 10;
const MIN_CHANCES = 20;
const TREND_DAYS = 180;
const TREND_GAMES = 20;
/** Mistakes in both windows together before a change is called. */
const MIN_MISTAKES = 6;
const P_TREND = 0.1;
const FORECAST_DAYS = 7;
const RECENT_DAYS = 30;
const MIN_ANSWERS = 20;
const TARGET_RETENTION = 0.9;
const MASTERED_DAYS = 60;
const TOP_OPENINGS = 3;
/** Games and moves before a clock habit has a rate. */
const CLOCK_GAMES = 50;
const CLOCK_MOVES = 100;

const safety = ['theirThreat', 'theirReply'];
const trendSkills: [TrendSkillKey, layers: string[]][] = [
  ['safety', safety],
  ['tactics', ['ownTactic']],
  ['calculation', ['calculation']],
];

const sum = (values: Iterable<number>) => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};
const mean = (values: (number | null)[]) => {
  const known = values.filter((value) => value !== null);
  return known.length ? sum(known) / known.length : null;
};
const ratio = (part: number, all: number) => (all ? part / all : null);
/** Rounds halves to even, as the old scores were. */
function rounded(value: number) {
  const up = Math.round(value);
  return up - value === 0.5 && up % 2 ? up - 1 : up;
}
const thousandths = (value: number) => Math.round(value * 1000) / 1000;

function periodOf(range: ProgressRange, now: Date): Period {
  const days = RANGE_DAYS[range];
  const ago = (count: number) =>
    stamp(new Date(now.getTime() - count * DAY_MS));
  return {
    start: days ? ago(days) : null,
    end: ago(0),
    previous: days ? ago(2 * days) : null,
  };
}

/** Graded answers to your positions, oldest first. */
export function gradedAnswers(library: Library, records: Records) {
  const games = new Map(library.games.map((game) => [game.key, game]));
  return [...records.values()]
    .flatMap(({ kind, id, data }) => {
      const game = games.get(String(data.game));
      if (kind !== 'card_review' || !data.rating || !game) return [];
      const ply = Number(data.ply);
      return {
        key: positionKey(game.key, ply),
        game,
        ply,
        at: String(data.reviewed_at),
        order: Number(id.split(':')[2]) || 0,
        correct: !!data.correct,
        rating: String(data.rating),
        stability: Number(data.stability_after ?? 0),
      };
    })
    .sort((a, b) => a.at.localeCompare(b.at) || a.order - b.order);
}
/** First tries at puzzles, oldest first; `own` ones were solved here. */
export const puzzleTries = (records: Records) =>
  [...records.values()]
    .flatMap(({ kind, id, data }) =>
      kind === 'puzzle_attempt' && data.source !== PUZZLE_RETRY
        ? {
            at: String(data.attempted_at),
            order: Number(id.split(':')[2]) || 0,
            id: String(data.puzzle_id),
            rating: Number(data.puzzle_rating) || 0,
            own: data.source === 'knightly',
            correct: !!data.success,
            themes: (parsed(data.themes) ?? []) as string[],
            family: data.family_game
              ? positionKey(String(data.family_game), Number(data.family_ply))
              : undefined,
          }
        : [],
    )
    .sort((a, b) => a.at.localeCompare(b.at) || a.order - b.order);

/** First tries in practice at each tactic, in this period and the last. */
function strengthOf(library: Library, records: Records, period: Period) {
  const answers = gradedAnswers(library, records);
  const puzzles = puzzleTries(records).filter((puzzle) => puzzle.own);
  const count = (tactic: string, from: string | null, to: string): Rate => {
    const tries = [
      ...answers.filter(({ game, ply }) => playedTactic(game, ply) === tactic),
      ...puzzles.filter(
        ({ themes }) =>
          themes.includes(tactic) &&
          // Every back-rank mate is also tagged a mate.
          !(tactic === 'mate' && themes.includes('backRankMate')),
      ),
    ].filter(({ at }) => at < to && (!from || at >= from));
    return {
      attempts: tries.length,
      first_try: tries.filter(({ correct }) => correct).length,
    };
  };
  const { start, end, previous } = period;
  return tactics.map((pattern) => ({
    pattern,
    ...count(pattern, start, end),
    previous: start && previous ? count(pattern, previous, start) : null,
  }));
}

function kpisOf(games: GameFacts[], least = 1): Kpis {
  const analysed = games.filter((game) => game.analysed);
  const winning = analysed.filter((game) => game.was_winning);
  const losing = analysed.filter((game) => game.was_lost);
  const accuracies = analysed.flatMap(({ stats }) => stats.accuracy ?? []);
  const enough = (sample: unknown[], value: number | null) =>
    sample.length >= least ? value : null;
  const share = (sample: GameFacts[], good: (game: GameFacts) => boolean) =>
    enough(sample, ratio(sample.filter(good).length, sample.length));
  return {
    blunders_per_game: enough(
      analysed,
      mean(analysed.map((game) => game.blunders)),
    ),
    conversion: share(winning, (game) => game.outcome === 'win'),
    punish_rate: enough(
      analysed,
      ratio(
        sum(analysed.map(({ stats }) => stats.punished[0])),
        sum(analysed.map(({ stats }) => stats.punished[1])),
      ),
    ),
    comeback_rate: share(losing, (game) => game.outcome !== 'loss'),
    accuracy: enough(accuracies, mean(accuracies)),
    opening_edge: enough(
      analysed,
      mean(analysed.map(({ stats }) => stats.edge)),
    ),
    analysed: analysed.length,
  };
}

function phaseAccuracy(games: GameFacts[], least = 1) {
  const of = (phase: (typeof phases)[number]) => {
    const played = games.flatMap(({ stats }) => {
      const found = stats.phases[phase];
      return found ? [found] : [];
    });
    const moves = sum(played.map(([, count]) => count));
    return {
      accuracy:
        played.length >= least
          ? ratio(sum(played.map(([total]) => total)), moves)
          : null,
      moves,
      games: played.length,
    };
  };
  return {
    opening: of('opening'),
    middlegame: of('middlegame'),
    endgame: of('endgame'),
  };
}

const isSettled = (game: GameFacts) =>
  game.slips.every(({ layer }) => layer && layer !== 'unknown');
const layerCount = (game: GameFacts, layers: string[]) =>
  game.slips.filter(({ layer }) => layer && layers.includes(layer)).length;

function layersOf(games: GameFacts[]) {
  const counts = {
    theirThreat: 0,
    theirReply: 0,
    calculation: 0,
    ownTactic: 0,
    other: 0,
    pending: 0,
  };
  for (const { layer } of games.flatMap((game) => game.slips))
    counts[
      layer && layer in counts ? (layer as keyof typeof counts) : 'pending'
    ]++;
  return counts;
}

/** The five scores of one period: a plain success rate each. */
function skillsOf(games: GameFacts[], practice: Rate) {
  const analysed = games.filter((game) => game.analysed);
  const settled = analysed.filter(isSettled);
  const rate = (
    successes: number,
    attempts: number,
    { length }: GameFacts[],
    chances = MIN_CHANCES,
  ): Sample => {
    const reason =
      length < MIN_GAMES
        ? 'few_games'
        : chances < MIN_CHANCES
          ? 'few_chances'
          : null;
    return {
      score: !reason && attempts ? rounded((100 * successes) / attempts) : null,
      reason,
      successes,
      attempts,
      games: length,
      excluded: 0,
    };
  };
  const layered = (layers: string[]) => (game: GameFacts) =>
    layerCount(game, layers) +
    Object.values(game.stats.layers).filter((layer) => layers.includes(layer))
      .length;
  const found = sum(settled.map(({ stats }) => stats.tactics));
  const chances = found + sum(settled.map(layered(['ownTactic'])));
  const held = sum(settled.map(({ stats }) => stats.forcing[0]));
  const started = held + sum(settled.map(({ stats }) => stats.forcing[1]));
  const winning = analysed.filter((game) => game.was_winning);
  const losing = analysed.filter((game) => game.was_lost);
  const excluded = analysed.length - settled.length;
  const skills: Record<SkillAxisKey, Sample> = {
    safety: {
      ...rate(
        settled.filter((game) => !layered(safety)(game)).length,
        settled.length,
        settled,
      ),
      excluded,
    },
    tactics: {
      ...rate(
        found + practice.first_try,
        chances + practice.attempts,
        settled,
        chances,
      ),
      excluded,
    },
    calculation: { ...rate(held, started, settled, started), excluded },
    converting: rate(
      winning.filter((game) => game.outcome === 'win').length,
      winning.length,
      winning,
    ),
    defending: rate(
      losing.filter((game) => game.outcome !== 'loss').length,
      losing.length,
      losing,
    ),
  };
  return skills;
}

function skillShape(
  current: GameFacts[],
  previous: GameFacts[] | null,
  strength: ReturnType<typeof strengthOf>,
): Overview['skill_shape'] {
  const total = (rates: (Rate | null)[]): Rate => ({
    attempts: sum(rates.map((rate) => rate?.attempts ?? 0)),
    first_try: sum(rates.map((rate) => rate?.first_try ?? 0)),
  });
  const now = skillsOf(current, total(strength));
  const before =
    previous &&
    skillsOf(previous, total(strength.map((tactic) => tactic.previous)));
  const axes = (Object.keys(now) as SkillAxisKey[]).map((key) => ({
    key,
    ...now[key],
    // A past score is a comparison, so it needs one to compare with.
    previous: before && {
      ...before[key],
      score: now[key].score === null ? null : before[key].score,
    },
  }));
  return { version: 1, axes };
}

/** How likely a split at least this uneven is by chance: exact and two-sided. */
function chanceOf(recent: number, earlier: number) {
  const all = recent + earlier;
  let ways = 1;
  let tail = 0;
  for (let i = 0; i <= Math.min(recent, earlier); i++) {
    tail += ways;
    ways = (ways * (all - i)) / (i + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** all);
}

/** Each skill's mistakes in your recent games against the games before. */
function trendOf(library: Library, records: Records, today: string): GameTrend {
  const since = `${addDays(today, -TREND_DAYS)}T00:00:00Z`;
  const eligible = library.games.filter(
    (game) =>
      game.rated &&
      game.analysed &&
      (game.played_at ?? '') >= since &&
      isSettled(game),
  );
  const half = Math.min(TREND_GAMES, Math.floor(eligible.length / 2));
  const window = half < MIN_GAMES ? 0 : half;
  const recent = eligible.slice(0, window);
  const earlier = eligible.slice(window, 2 * window);
  const start = recent.at(-1)?.played_at ?? null;
  const first = earlier.at(-1)?.played_at ?? '';
  const practiced = [
    ...gradedAnswers(library, records).map(({ at, game, ply }) => ({
      at,
      tag:
        game.slips.find((slip) => slip.ply === ply)?.layer ??
        game.stats.layers[ply],
    })),
    ...puzzleTries(records).flatMap(({ at, own }) =>
      own ? { at, tag: 'ownTactic' } : [],
    ),
    ...[...records.values()].flatMap(({ kind, data }) =>
      kind === 'threat_review' && data.rating
        ? { at: String(data.reviewed_at), tag: 'theirThreat' }
        : [],
    ),
  ].filter(({ at }) => start && at >= first);
  return {
    version: 1,
    window,
    games: eligible.length,
    reason: window ? null : 'few_games',
    since: start,
    skills: trendSkills.map(([key, layers]) => {
      const count = (games: GameFacts[]) =>
        sum(games.map((game) => layerCount(game, layers)));
      const [now, before] = [count(recent), count(earlier)];
      const cost = sum(
        recent
          .flatMap((game) => game.slips)
          .filter(({ layer }) => layer && layers.includes(layer))
          .map((slip) => slip.lost),
      );
      const mine = practiced.filter(({ tag }) => tag && layers.includes(tag));
      const lately = mine.filter(({ at }) => at >= (start ?? '')).length;
      return {
        key,
        recent: now,
        earlier: before,
        cost: window ? Math.round((cost / window) * 10) / 10 : null,
        change:
          now + before < MIN_MISTAKES
            ? null
            : chanceOf(now, before) >= P_TREND
              ? 'same'
              : now < before
                ? 'fewer'
                : 'more',
        practice: { recent: lately, earlier: mine.length - lately },
      };
    }),
  };
}

/** How you use the clock in Chess.com 10+0 games. */
function clockOf(games: GameFacts[]): Overview['time_management'] {
  const timed = games.flatMap(({ id, stats }) =>
    stats.clock ? [{ id, clock: stats.clock }] : [],
  );
  type Group = 'low' | 'fast' | 'long';
  const metric = (group: Group, games: number, moves: number) => {
    const played = timed.filter(({ clock }) => clock[group].decisions);
    const decisions = sum(played.map(({ clock }) => clock[group].decisions));
    const numerator = sum(played.map(({ clock }) => clock[group].hits));
    const ready = played.length >= games && decisions >= moves;
    return {
      numerator,
      decisions,
      games: played.length,
      rate: ready ? numerator / decisions : null,
      reason: ready ? null : ('insufficient_sample' as const),
      examples: played
        .flatMap(({ id, clock }) =>
          clock[group].examples.map(([ply, san, seconds, starting_clock]) => ({
            game_id: id,
            ply,
            san,
            seconds,
            starting_clock,
          })),
        )
        .slice(0, 3),
    };
  };
  const pressure = metric('low', 1, 1);
  const known = timed.filter(({ clock }) => clock.timeout !== null);
  const timeouts = known.filter(({ clock }) => clock.timeout);
  return {
    policy: '10+0-descriptive-v1',
    control: '600+0',
    analysis_versions: [
      ...new Set(timed.map(({ clock }) => clock.version)),
    ].sort(),
    analysed_games: timed.length,
    timed_decisions: pressure.decisions,
    excluded_decisions:
      sum(timed.map(({ clock }) => clock.moves)) - pressure.decisions,
    pressure,
    fast: metric('fast', CLOCK_GAMES, CLOCK_MOVES),
    long: metric('long', CLOCK_GAMES, CLOCK_MOVES),
    timeouts: {
      losses: timeouts.length,
      games: known.length,
      examples: timeouts.slice(0, 3).map(({ id }) => id),
    },
  };
}

/** Your most played openings, each named after its commonest variation. */
function topOpenings(games: GameFacts[]): Overview['top_openings'] {
  const groups = new Map<string, GameFacts[]>();
  for (const game of games) {
    if (!game.eco || !game.color) continue;
    const key = `${game.eco} ${game.color}`;
    groups.set(key, [...(groups.get(key) ?? []), game]);
  }
  return [...groups.values()]
    .sort((a, b) => b.length - a.length)
    .slice(0, TOP_OPENINGS)
    .flatMap((played) => {
      const [first] = played;
      if (!first?.color) return [];
      const names = new Map<string, number>();
      for (const { opening } of played)
        if (opening) names.set(opening, (names.get(opening) ?? 0) + 1);
      const [name] = [...names].sort(([, a], [, b]) => b - a);
      return {
        eco: first.eco,
        opening: name?.[0] ?? null,
        color: first.color,
        games: played.length,
        win_rate:
          played.filter((game) => game.outcome === 'win').length /
          played.length,
      };
    });
}

/** Rated games of a period, oldest first. */
const ratedBetween = (
  { games }: Library,
  from: string | null,
  to: string | null,
) =>
  games
    .filter(
      ({ rated, played_at }) =>
        rated &&
        (!from || (played_at ?? '') >= from) &&
        (!to || (played_at ?? '') < to),
    )
    .reverse();

/** The latest rating, its change over the period and the best in it. Without a
 * game in the period, the last one known. */
function ratingOf(current: GameFacts[], earlier: GameFacts[]) {
  const ratings = current.flatMap(({ stats }) => stats.rating ?? []);
  const before = earlier.findLast(({ stats }) => stats.rating)?.stats.rating;
  const latest = ratings.at(-1) ?? null;
  const baseline = before ?? ratings[0];
  return {
    current: latest ?? before ?? null,
    change: latest && baseline ? latest - baseline : null,
    best: ratings.length ? Math.max(...ratings) : null,
  };
}

export function overviewOf(
  library: Library,
  records: Records,
  range: ProgressRange,
  now: Date,
): Overview {
  const period = periodOf(range, now);
  const { start, previous: from } = period;
  const current = ratedBetween(library, start, null);
  const previous = start && from ? ratedBetween(library, from, start) : null;
  const earlier = start ? ratedBetween(library, null, start) : [];
  const day = (game: GameFacts | undefined) =>
    Date.parse((game?.played_at ?? '').slice(0, 10)) || 0;
  const days =
    RANGE_DAYS[range] ?? (day(current.at(-1)) - day(current[0])) / DAY_MS;
  return {
    range,
    time_management: clockOf(current),
    rating: ratingOf(current, earlier),
    site_ratings: (['chesscom', 'lichess'] as const).flatMap((source) => {
      const own = (game: GameFacts) => game.source === source;
      const rating = ratingOf(current.filter(own), earlier.filter(own));
      return rating.current === null ? [] : [{ source, ...rating }];
    }),
    games_played: current.length,
    games_per_week: current.length / Math.max(1, days / 7),
    games_analysed: current.filter((game) => game.analysed).length,
    rating_series: current.flatMap((game) =>
      game.stats.rating && game.played_at
        ? {
            id: game.id,
            played_at: game.played_at,
            rating: game.stats.rating,
            opponent: game.opponent,
            outcome: game.outcome,
            source: game.source,
          }
        : [],
    ),
    kpis: kpisOf(current),
    previous_kpis: previous?.length ? kpisOf(previous, MIN_GAMES) : null,
    phase_accuracy: {
      current: phaseAccuracy(current),
      previous: previous && phaseAccuracy(previous, MIN_GAMES),
    },
    layers: layersOf(current),
    top_openings: topOpenings(current),
    skill_shape: skillShape(
      current,
      previous,
      strengthOf(library, records, period),
    ),
    game_trend: trendOf(library, records, localDay(now)),
  };
}

type Patterns = z.infer<typeof patternsSchema>;

/** The deck now, by tactic. */
function memoryByPattern({ cards, holds }: Practice): Patterns['memory'] {
  const found = new Map<string, NonNullable<Patterns['memory']>[number]>();
  for (const card of cards.values()) {
    if (card.data.suspended_at) continue;
    const pattern = card.game.patterns[card.ply] ?? 'pending';
    const row = found.get(pattern) ?? {
      pattern,
      total: 0,
      mastered: 0,
      learning: 0,
      new: 0,
    };
    found.set(pattern, row);
    row.total++;
    const stability = memoryOf(card.data)?.stability ?? 0;
    if (holds(card, stability, MASTERED_DAYS)) row.mastered++;
    else if (card.data.reviews) row.learning++;
    else row.new++;
  }
  const last = ({ pattern }: { pattern: string }) =>
    nameless.includes(pattern) ? 1 : 0;
  return [...found.values()].sort(
    (a, b) =>
      last(a) - last(b) ||
      b.total - a.total ||
      (a.pattern < b.pattern ? -1 : 1),
  );
}

/** Whether reviewing works: what is due, and what is still remembered. */
function deckHealth(
  library: Library,
  records: Records,
  { cards, today, now }: Practice,
): Patterns['deck_health'] {
  const due = [...cards.values()].flatMap((card) =>
    card.due && card.data.fsrs && !card.data.suspended_at
      ? [card.due < today ? today : card.due]
      : [],
  );
  const since = stamp(new Date(now.getTime() - RECENT_DAYS * DAY_MS));
  const rate = (results: boolean[]) => ({
    rate: thousandths(results.filter(Boolean).length / results.length),
    answers: results.length,
  });
  const met = new Map<string, string>();
  const kept: boolean[] = [];
  for (const { key, at, rating } of gradedAnswers(library, records)) {
    const first = met.get(key) ?? at;
    met.set(key, first);
    // The first answer is learning, not remembering.
    if (at > first && at >= since) kept.push(rating !== 'again');
  }
  const noticed = [...records.values()].flatMap(({ kind, data }) =>
    kind === 'unannounced_answer' &&
    data.kind === 'critical' &&
    String(data.answered_at) >= since
      ? [!!data.correct]
      : [],
  );
  return {
    forecast: Array.from({ length: FORECAST_DAYS }, (_, index) => {
      const date = addDays(today, index);
      return { date, due: due.filter((day) => day === date).length };
    }),
    retention:
      kept.length >= MIN_ANSWERS
        ? { ...rate(kept), target: TARGET_RETENTION }
        : null,
    // This device schedules with the standard parameters.
    tuned: false,
    noticing: noticed.length >= MIN_ANSWERS ? rate(noticed) : null,
  };
}

export function patternsOf(
  library: Library,
  records: Records,
  practice: Practice,
  range: ProgressRange,
): Patterns {
  const period = periodOf(range, practice.now);
  const found = new Map<string, Patterns['patterns'][number]>();
  for (const game of ratedBetween(library, period.start, null)) {
    const kinds = new Map(game.slips.map(({ ply, kind }) => [ply, kind]));
    const plies = new Set([
      ...Object.keys(game.patterns).map(Number),
      ...kinds.keys(),
    ]);
    for (const ply of plies) {
      const pattern = game.patterns[ply] ?? 'pending';
      const row = found.get(pattern) ?? {
        pattern,
        total: 0,
        blunder: 0,
        mistake: 0,
        miss: 0,
      };
      found.set(pattern, row);
      row.total++;
      const kind = kinds.get(ply);
      if (kind === 'blunder' || kind === 'mistake' || kind === 'miss')
        row[kind]++;
    }
  }
  const pending = found.get('pending')?.total ?? 0;
  found.delete('pending');
  const last = ({ pattern }: { pattern: string }) =>
    pattern === 'other' ? 1 : 0;
  return {
    range,
    pending,
    patterns: [...found.values()].sort(
      (a, b) => last(a) - last(b) || b.total - a.total,
    ),
    strength: strengthOf(library, records, period),
    memory: memoryByPattern(practice),
    deck_health: deckHealth(library, records, practice),
  };
}
