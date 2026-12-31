import type { JourneyMap } from './api/journey-contract';
import type { SavedRecord } from './api/record-sync';
import { type Lesson, posts } from './curriculum';
import { schedule } from './fsrs';
import { addDays, localDay, savedDays, stamp } from './saved-days';
import {
  type GameFacts,
  type Library,
  nameless,
  parsed,
  playedTactic,
  STOPPED_DAYS,
} from './saved-games';
import {
  memoryOf,
  type Practice,
  type PracticePosition,
  positionKey,
  settingRecord,
  type Watch,
} from './saved-practice';
import { gradedAnswers, puzzleTries } from './saved-progress';

/** The path home: stars, ranks, posts, nights kept and the days ahead, worked
 * out from the account's saved records. The rules are the retained backend's
 * (watch.py, path.py, wards.py, extra.py). */

type Records = ReadonlyMap<string, SavedRecord>;
/** A move to show, before its board and name are read from its game. */
export type Shown = { game: GameFacts; ply: number };
type Held = { held: number; slipped: number; stopped: number };
type Reached = Record<
  string,
  {
    entered?: string;
    entered_at?: string;
    cleared?: string | null;
    tested_out?: boolean;
  }
>;
/** A finished extra lesson: `n` is its place that day, and `cards` the game
 * and ply of each position it held, in order. */
type ExtraLog = Held & { day: string; n: number; cards: [number, number][] };

const AHEAD_DAYS = 7;
const AHEAD_MOVES = 3;
const NIGHT_MILESTONES = [7, 30, 100, 365];
const RECENT_DAYS = 90;
/** A lesson is held once a workbook of it is answered, and most of its last
 * page is right. What your games show needs only the page. */
const VOLUME = 36;
const PAGE = 12;
const PAGE_RIGHT = 10;
const GAMES_SHOW = { rate: 0.8, chances: 10 };
const GAMES_AGAINST = { rate: 0.5, chances: 20 };
/** Tactics recognized in games, by the puzzle themes they stand for. */
const gameMotifs: Record<string, string> = {
  fork: 'fork',
  pin: 'pin',
  skewer: 'skewer',
  discoveredAttack: 'discoveredAttack',
  backRankMate: 'backRankMate',
  smotheredMate: 'smotheredMate',
  trappedPiece: 'trappedPiece',
  mateIn1: 'mate',
  mateIn2: 'mate',
  mateIn3: 'mate',
};
const MASTERED_DAYS = 60;
/** A rank stands after every third post, and the last after the final one. */
const POSTS_PER_RANK = 3;
const rankNames: [key: string, name: string][] = [
  ['squire', 'Squire'],
  ['knight', 'Knight'],
  ['banneret', 'Knight Banneret'],
  ['captain', 'Captain of the Watch'],
  ['warden', 'Warden of the March'],
];
const ranks: { key: string; name: string; post: number | null }[] = [
  { key: 'page', name: 'Page', post: null },
  ...rankNames.flatMap(([key, name], group) =>
    ['I', 'II', 'III'].map((numeral, index) => ({
      key: `${key}-${index + 1}`,
      name: `${name} ${numeral}`,
      post: (group * 3 + index + 1) * POSTS_PER_RANK,
    })),
  ),
  { key: 'castellan', name: 'Castellan', post: posts.length },
];

const dayOf = (at: string) => localDay(new Date(at));
const settingOf = (records: Records, key: string) =>
  parsed(records.get(`setting/${key}`)?.data.value);
/** Older games first, as the old server numbered them. */
const byGame = (a: Shown, b: Shown) =>
  (a.game.played_at ?? '').localeCompare(b.game.played_at ?? '') ||
  a.game.id - b.game.id ||
  a.ply - b.ply;
const tally = (results: { correct: boolean }[]) => {
  const held = results.filter(({ correct }) => correct).length;
  return { held, slipped: results.length - held };
};

/** What the path is read from, worked out once for each request. */
function evidenceOf(library: Library, records: Records, practice: Practice) {
  const { today, cards, holds } = practice;
  const answers = gradedAnswers(library, records);
  const puzzles = puzzleTries(records);
  const stabilityOf = (card: PracticePosition) =>
    memoryOf(card.data)?.stability ?? 0;
  const crossed = new Map<string, string>();
  for (const { key, at, stability } of answers)
    if (stability >= STOPPED_DAYS && !crossed.has(key)) crossed.set(key, at);
  const families = new Map<string, string>();
  for (const { family, correct, at } of puzzles)
    if (family && correct && !families.has(family)) families.set(family, at);
  /** Whether a move needs a puzzle of its tactic solved before it counts. */
  const hasFamily = ({ game, ply }: Shown) =>
    !nameless.includes(game.patterns[ply] ?? 'other');

  /** Moves that have stopped slipping, oldest first, by when they first did.
   * One that slips again keeps its star. */
  const stars = [...cards.values()]
    .flatMap((card) => {
      const { data, key } = card;
      const saved = data.mastered_at as string | undefined;
      const held =
        crossed.get(key) ??
        (stabilityOf(card) >= STOPPED_DAYS
          ? String(data.last_reviewed_at ?? data.added_at)
          : undefined);
      const family = hasFamily(card) ? families.get(key) : '';
      const earned =
        held && family !== undefined && (family > held ? family : held);
      const at = saved ?? earned;
      return at ? [{ card, at }] : [];
    })
    .sort((a, b) => a.at.localeCompare(b.at) || byGame(a.card, b.card));

  const nights = [...savedDays(records.values())]
    .filter(([day, { goal, game }]) => day <= today && (goal || game))
    .map(([day]) => day)
    .sort();
  const place = ({ game, ply }: Shown) =>
    library.cards.get(game.key)?.find((card) => card.ply === ply);
  return {
    ...practice,
    library,
    records,
    answers,
    puzzles,
    stars,
    nights,
    stabilityOf,
    hasFamily,
    place,
    holds,
  };
}
type Evidence = ReturnType<typeof evidenceOf>;

/** Every finished extra lesson, with the last one added once it is done. */
function extraLog(evidence: Evidence): ExtraLog[] {
  const { records, cards, answers, puzzles, stars } = evidence;
  const saved = settingOf(records, 'extra_watch_log');
  const log = Array.isArray(saved) ? (saved as ExtraLog[]) : [];
  const watch = settingOf(records, 'extra_watch') as Watch | undefined;
  if (!watch?.day || !watch.total) return log;
  const { day, total, kept } = watch;
  if (log.some((entry) => entry.day === day && entry.n === kept + 1))
    return log;
  const graded = answers.filter(({ at }) => dayOf(at) === day);
  const tried = puzzles.filter(({ at, own }) => own && dayOf(at) === day);
  /** Questions of this kind answered that day. */
  const asked = (kind: string, time: string) => [
    ...new Set(
      [...records.values()].flatMap(({ kind: is, data }) =>
        is === kind && dayOf(String(data[time])) === day
          ? [positionKey(String(data.game), Number(data.ply))]
          : [],
      ),
    ),
  ];
  const others =
    asked('threat_review', 'reviewed_at').filter((key) => !cards.has(key))
      .length + asked('unannounced_answer', 'answered_at').length;
  const answered =
    new Set(graded.map(({ key }) => key)).size -
    watch.cards +
    others -
    (watch.others ?? 0) +
    tried.length -
    watch.puzzles;
  if (answered < total) return log;
  const items = [
    ...graded.slice(watch.cards).map((item) => ({ ...item, card: true })),
    ...tried
      .slice(watch.puzzles)
      .map((item) => ({ ...item, card: false, game: null, ply: 0 })),
  ]
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(0, total);
  const [from, to] = [items[0]?.at ?? '', items.at(-1)?.at ?? ''];
  return [
    ...log,
    {
      day,
      n: kept + 1,
      ...tally(items),
      stopped: stars.filter(({ at }) => at >= from && at <= to).length,
      cards: items.flatMap(({ game, ply }) =>
        game ? [[game.id, ply] as [number, number]] : [],
      ),
    },
  ];
}

/** A day's answers outside its extra lessons. The old server logged those by
 * its own game numbers, so they are found by their run of plies. */
function nightAnswers({ answers }: Evidence, log: ExtraLog[], day: string) {
  const all = answers.filter(({ at }) => dayOf(at) === day);
  const extra = new Set<string>();
  for (const { cards } of log.filter((entry) => entry.day === day)) {
    const start = all.findIndex((_, from) =>
      cards.every(([, ply], index) => all[from + index]?.ply === ply),
    );
    if (start >= 0)
      for (const { key } of all.slice(start, start + cards.length))
        extra.add(key);
  }
  return all.filter(({ key }) => !extra.has(key));
}

/** A move's chances in your rated games lately, and how many you took. */
function gameChances(evidence: Evidence) {
  const { library, records, today } = evidence;
  const since = `${addDays(today, -RECENT_DAYS)}T00:00:00Z`;
  const motifs = new Map<string, [found: number, all: number]>();
  for (const game of library.games)
    if (game.rated && (game.played_at ?? '') >= since)
      for (const [motif, [found, all]] of Object.entries(game.chances)) {
        const [taken, met] = motifs.get(motif) ?? [0, 0];
        motifs.set(motif, [taken + found, met + all]);
      }
  const games = new Map(library.games.map((game) => [game.key, game]));
  const loose: [number, number] = [0, 0];
  for (const { kind, data } of records.values()) {
    const game = games.get(String(data.game));
    if (kind !== 'threat_card' || data.kind !== 'vision' || !game) continue;
    loose[1]++;
    if (game.stats.captures.includes(Number(data.ply))) loose[0]++;
  }
  return ({ themes }: Lesson): [found: number, all: number] => {
    // Taking loose pieces is judged on the questions made from your games.
    if (!themes.length) return loose;
    const names = new Set(themes.flatMap((theme) => gameMotifs[theme] ?? []));
    const rates = [...names].flatMap((name) => {
      const rate = motifs.get(name);
      return rate ? [rate] : [];
    });
    return [
      rates.reduce((sum, [found]) => sum + found, 0),
      rates.reduce((sum, [, all]) => sum + all, 0),
    ];
  };
}

/** Every post with its lessons: those cleared, the one you are at, and those
 * ahead. Only what was answered since a post was reached counts toward it, and
 * a post once cleared stays cleared. */
function walk(evidence: Evidence) {
  const { records, cards, puzzles, today, now, holds, stabilityOf } = evidence;
  const since = `${addDays(today, -RECENT_DAYS)}T00:00:00Z`;
  const tries = puzzles.filter(({ at }) => at >= since);
  const looks = [...records.values()]
    .flatMap(({ kind, id, data }) => {
      const key = positionKey(String(data.game), Number(data.ply));
      const at = String(data.reviewed_at);
      return kind === 'threat_review' &&
        data.rating &&
        at >= since &&
        evidence.threats.get(key)?.data.kind === 'vision'
        ? [{ at, id: Number(id.split(':')[2]) || 0, correct: !!data.correct }]
        : [];
    })
    .sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);
  const known = new Set(
    [...cards.values()]
      .filter(
        (card) =>
          !card.data.suspended_at &&
          holds(card, stabilityOf(card), MASTERED_DAYS),
      )
      .map((card) => playedTactic(card.game, card.ply)),
  );
  const chancesOf = gameChances(evidence);
  const saved = (settingOf(records, 'wards_reached') ?? {}) as Reached;
  const reached: Reached = { ...saved };

  function lessonOf(lesson: Lesson, from: string | undefined) {
    const { themes } = lesson;
    const results = from
      ? (themes.length
          ? tries.filter((puzzle) =>
              puzzle.themes.some((theme) => themes.includes(theme)),
            )
          : looks
        ).filter(({ at }) => at >= from)
      : [];
    const page_right = tally(results.slice(-PAGE)).held;
    const [game_found, game_chances] = chancesOf(lesson);
    const rate = game_found / game_chances;
    const games: 'yes' | 'not_yet' | null =
      game_chances >= GAMES_SHOW.chances && rate >= GAMES_SHOW.rate
        ? 'yes'
        : game_chances >= GAMES_AGAINST.chances && rate < GAMES_AGAINST.rate
          ? 'not_yet'
          : null;
    const atBar = (volume: number) =>
      results.length >= volume && page_right >= PAGE_RIGHT;
    const shown = games === 'yes' || themes.some((theme) => known.has(theme));
    return {
      key: lesson.key,
      name: lesson.name,
      track: lesson.track,
      step: lesson.step,
      held: (games !== 'not_yet' && atBar(VOLUME)) || (shown && atBar(PAGE)),
      solves: tally(results).held,
      answered: results.length,
      page_right,
      game_found,
      game_chances,
      games,
      teachable: true,
    };
  }

  let current = false;
  const wards = posts.map(({ key, name, lessons }, index) => {
    const entry = saved[key];
    const from =
      entry?.entered_at ??
      (entry?.entered ? `${entry.entered}T00:00:00Z` : undefined);
    const taught = lessons.map((lesson) => lessonOf(lesson, from));
    const cleared =
      !current && (!!entry?.cleared || taught.every(({ held }) => held));
    // With every post cleared, you stay at the last.
    const here = !current && (!cleared || index === posts.length - 1);
    current ||= here;
    if (here || cleared) {
      const next: Reached[string] = entry
        ? { entered: today, ...entry }
        : { entered: today, entered_at: stamp(now), cleared: null };
      if (!here) next.cleared ||= today;
      reached[key] = next;
    }
    return {
      key,
      name,
      index: index + 1,
      state: here
        ? ('current' as const)
        : cleared
          ? ('cleared' as const)
          : ('ahead' as const),
      entered_on: reached[key]?.entered ?? null,
      cleared_on: reached[key]?.cleared ?? null,
      tested_out: !!reached[key]?.tested_out,
      // Worked out where the puzzles are at hand (saved-lessons.ts).
      suggest_test_out: false,
      lessons: taught,
    };
  });
  return { wards, reached, changed: !same(saved, reached) };
}
const same = (a: Reached, b: Reached) =>
  posts.every(
    ({ key }) =>
      a[key]?.entered === b[key]?.entered &&
      a[key]?.cleared === b[key]?.cleared,
  );

/** Every rank and the day it was reached; one once reached is never lost. */
function ranksOf({ records, nights }: Evidence, reached: Reached) {
  const saved = (settingOf(records, 'ranks_reached') ?? {}) as Record<
    string,
    string
  >;
  return ranks.map(({ key, name, post }) => {
    const cleared = posts
      .slice(0, post ?? 0)
      .map((before) => reached[before.key]?.cleared ?? '');
    const earned = post
      ? cleared.every(Boolean) && cleared.sort().at(-1)
      : nights[0];
    return { key, name, post, reached_on: saved[key] ?? (earned || null) };
  });
}

/** The next days' moves, those one answer from stopping first. */
function aheadOf({ cards, today, holds, place }: Evidence) {
  const due = [...cards.values()].flatMap((card) => {
    const memory = memoryOf(card.data);
    const at = (parsed(card.data.fsrs) as { due?: string } | undefined)?.due;
    if (!memory || !at || !card.due || card.data.suspended_at) return [];
    const after = schedule(memory, 'good', new Date(at), null).memory;
    return [
      {
        game: card.game,
        ply: card.ply,
        due: card.due,
        held: place(card)?.held ?? 0,
        last_check: holds(card, after.stability, STOPPED_DAYS),
      },
    ];
  });
  return Array.from({ length: AHEAD_DAYS }, (_, index) => {
    const date = addDays(today, index + 1);
    const moves = due
      .filter((move) => move.due === date)
      .sort(
        (a, b) =>
          Number(b.last_check) - Number(a.last_check) ||
          b.held - a.held ||
          byGame(a, b),
      );
    return {
      date,
      due: moves.length,
      last_checks: moves.filter((move) => move.last_check).length,
      moves: moves.slice(0, AHEAD_MOVES),
    };
  });
}

/** Before any star: the held move closest to earning one. */
function firstStar(evidence: Evidence) {
  const { cards, stars, families, place, stabilityOf, hasFamily } = evidence;
  if (stars.length) return null;
  const days = (card: PracticePosition) =>
    Math.min(stabilityOf(card), STOPPED_DAYS);
  const [best] = [...cards.values()]
    .filter((card) => place(card)?.state === 'held')
    .sort(
      (a, b) =>
        days(b) - days(a) ||
        (place(b)?.held ?? 0) - (place(a)?.held ?? 0) ||
        byGame(a, b),
    );
  if (!best) return null;
  return {
    game: best.game,
    ply: best.ply,
    days: Math.round(days(best) * 10) / 10,
    target: STOPPED_DAYS,
    needs_family: hasFamily(best) && !families.has(best.key),
  };
}

/** The records that keep what a later answer could not work out again: the
 * posts reached, and what a finished extra lesson held. */
function keepsakes(
  { records }: Evidence,
  log: ExtraLog[],
  reached?: Reached,
): SavedRecord[] {
  const saved = settingOf(records, 'extra_watch_log');
  return [
    ...(log.length > (Array.isArray(saved) ? saved.length : 0)
      ? [settingRecord('extra_watch_log', log)]
      : []),
    ...(reached ? [settingRecord('wards_reached', reached)] : []),
  ];
}

/** The posts with their lessons, where you are among them, and what to save. */
export function courseOf(
  library: Library,
  records: Records,
  practice: Practice,
) {
  const evidence = evidenceOf(library, records, practice);
  const { wards, reached, changed } = walk(evidence);
  return {
    wards,
    reached,
    saves: keepsakes(
      evidence,
      extraLog(evidence),
      changed ? reached : undefined,
    ),
  };
}

/** The journey map, its moves still to be named, and what to save with it. */
export function journeyOf(
  library: Library,
  records: Records,
  practice: Practice,
) {
  const evidence = evidenceOf(library, records, practice);
  const { stars, nights, holds, stabilityOf } = evidence;
  const { wards, reached, changed } = walk(evidence);
  const log = extraLog(evidence);
  const all = ranksOf(evidence, reached);
  const at = Math.max(
    0,
    all.findLastIndex((rank) => rank.reached_on),
  );
  const next = all.slice(at + 1).find((rank) => !rank.reached_on);
  const star_list = stars.map(({ card, at }) => ({
    game: card.game,
    ply: card.ply,
    earned_on: dayOf(at),
    dimmed: !holds(card, stabilityOf(card), STOPPED_DAYS),
  }));
  const states = [...library.cards.values()].flat();
  const inState = (state: string) =>
    states.filter((card) => card.state === state).length;
  const held = ({ day: date, held, slipped, stopped }: ExtraLog) => ({
    date,
    held,
    slipped,
    stopped,
  });
  return {
    saves: keepsakes(evidence, log, changed ? reached : undefined),
    journey: {
      stars: stars.length,
      rank: all[at]?.name ?? '',
      rank_reached_on: all[at]?.reached_on ?? null,
      next_rank: next?.name ?? null,
      next_post: next?.post ?? null,
      dimmed: star_list.filter((star) => star.dimmed).length,
      ranks: all,
      star_list,
      nights: {
        total: nights.length,
        milestones: NIGHT_MILESTONES.map((count) => ({
          nights: count,
          reached_on: nights[count - 1] ?? null,
        })),
      },
      wards,
      ahead: aheadOf(evidence),
      history: {
        nights: nights.map((date) => {
          const stopped = star_list.filter(
            (star) => star.earned_on === date,
          ).length;
          const extra = log
            .filter((entry) => entry.day === date)
            .reduce((sum, entry) => sum + entry.stopped, 0);
          return {
            date,
            ...tally(nightAnswers(evidence, log, date)),
            stopped: Math.max(0, stopped - extra),
          };
        }),
        extra: log.map(held),
      },
      first_star: firstStar(evidence),
      moves: {
        on_watch: inState('on_watch'),
        held: inState('held'),
        stopped: inState('stopped'),
      },
    } satisfies Partial<Record<keyof JourneyMap, unknown>>,
  };
}

/** A kept day's lesson: its moves, and where each stands now. */
export function nightOf(
  library: Library,
  records: Records,
  practice: Practice,
  date: string,
) {
  const evidence = evidenceOf(library, records, practice);
  const { nights, stars, place } = evidence;
  if (!nights.includes(date)) return;
  const log = extraLog(evidence);
  const answers = nightAnswers(evidence, log, date);
  const keys = new Set(answers.map(({ key }) => key));
  return {
    saves: keepsakes(evidence, log),
    night: {
      date,
      night: nights.indexOf(date) + 1,
      ...tally(answers),
      stopped: stars.filter(
        ({ card, at }) => keys.has(card.key) && dayOf(at) === date,
      ).length,
      moves: answers.map(({ game, ply, correct }) => {
        const now = place({ game, ply });
        return {
          game,
          ply,
          held_then: correct,
          state: now?.state ?? ('hidden' as const),
          due: now?.due ?? null,
        };
      }),
    },
  };
}
