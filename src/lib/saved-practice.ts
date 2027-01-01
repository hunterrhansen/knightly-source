import type { Deck } from './api/practice-contract';
import type { SavedRecord } from './api/record-sync';
import {
  type PuzzleSettings,
  puzzleSettingsSchema,
} from './api/settings-contract';
import { type Memory, type Rating, recall, schedule } from './fsrs';
import { addDays, localDay, stamp } from './saved-days';
import {
  type GameFacts,
  gameId,
  type Library,
  type Moment,
  nameless,
  parsed,
  STOPPED_DAYS,
} from './saved-games';

/** Practice worked out from the account's saved records: what is due today,
 * in what order, and what an answer changes. The rules are the retained
 * backend's (deck.py, drill.py, mix.py, game_trend.py). */

type Data = SavedRecord['data'];
type Position = { key: string; game: GameFacts; ply: number };
/** A position from the learner's games; `data` is empty until it is answered. */
export type PracticePosition = Position & { data: Data; due: string | null };
type Answer = Position & { day: string; at: string; data: Data };
export type Watch = {
  day: string;
  cards: number;
  others: number;
  puzzles: number;
  total: number;
  kept: number;
  /** The one puzzle theme it keeps to, when one was chosen. */
  theme?: string | null;
};

const PACES = { light: 3, standard: 5, intense: 10 };
const MAX_REVIEWS = 200;
const MASTERED_DAYS = 60;
const LEAD_GAME_DAYS = 3;
/** Positions in a day's lesson. */
const GOAL = 10;
const NEW_THREATS = 5;
/** More of them on taking loose pieces, while a post teaches it. */
const LOOSE_THREATS = 10;
const MAX_THREATS = 30;
/** Threat questions between two positions where nothing is threatened. */
const CALM_SHARE = 3;
/** "Your move" questions a day, and the days before one may come back. */
const MOMENTS = 2;
const REST_DAYS = 30;
const PUZZLES = 5;
const DAY_MS = 86_400_000;
const TREND_GAMES = 20;
const MIN_TREND_GAMES = 10;
const PRIOR_CHANCES = 25;
const skills = {
  safety: ['theirThreat', 'theirReply'],
  tactics: ['ownTactic'],
  calculation: ['calculation'],
} as const;
type Skill = keyof typeof skills;
type Focus = { key: Skill; cost: number; window: number };

export const positionKey = (game: string, ply: number) => `${game}/${ply}`;
/** `count` days before the UTC midnight of `day`, as games write their time. */
const since = (day: string, count: number) =>
  `${addDays(day, -count)}T00:00:00Z`;
const newest = (a: Position, b: Position) =>
  (b.game.played_at ?? '').localeCompare(a.game.played_at ?? '') ||
  a.ply - b.ply;

/** What FSRS remembers about a record's position. */
export function memoryOf(data: Data): Memory | undefined {
  const saved = parsed(data.fsrs) as
    | { stability?: number; difficulty?: number; last_review?: string }
    | undefined;
  return saved?.stability && saved.difficulty && saved.last_review
    ? {
        stability: saved.stability,
        difficulty: saved.difficulty,
        reviewedAt: saved.last_review,
      }
    : undefined;
}

/** Tactics by how often you find them, pulled toward your overall rate while
 * there are few chances to go by. */
export function weaknesses(games: GameFacts[], today: string) {
  const start = since(today, 90);
  const totals = new Map<string, [number, number]>();
  for (const game of games)
    if (game.rated && (game.played_at ?? '') >= start)
      for (const [motif, [found, all]] of Object.entries(game.chances)) {
        const sum = totals.get(motif) ?? [0, 0];
        totals.set(motif, [sum[0] + found, sum[1] + all]);
      }
  const sums = [...totals.values()];
  const overall =
    sums.reduce((sum, [found]) => sum + found, 0) /
    sums.reduce((sum, [, all]) => sum + all, 0);
  return new Map(
    [...totals].map(([motif, [found, all]]) => [
      motif,
      (found + PRIOR_CHANCES * overall) / (all + PRIOR_CHANCES),
    ]),
  );
}

/** What each skill's mistakes cost a game lately, and the costliest one. */
function trend(games: GameFacts[], today: string) {
  const start = since(today, 180);
  const eligible = games.filter(
    (game) =>
      game.rated &&
      game.analysed &&
      (game.played_at ?? '') >= start &&
      game.slips.every(({ layer }) => layer && layer !== 'unknown'),
  );
  const window = Math.min(TREND_GAMES, Math.floor(eligible.length / 2));
  const costs = new Map<string, number>();
  let focus: Focus | undefined;
  if (window < MIN_TREND_GAMES) return { costs, focus };
  const slips = eligible.slice(0, window).flatMap((game) => game.slips);
  for (const key of Object.keys(skills) as Skill[]) {
    const layers: readonly string[] = skills[key];
    const mine = slips.filter(({ layer }) => layers.includes(layer ?? ''));
    const lost = mine.reduce((sum, slip) => sum + slip.lost, 0) / window;
    const cost = Math.round(lost * 10) / 10;
    for (const layer of layers) costs.set(layer, cost);
    if (cost >= 1 && mine.length >= 3 && cost > (focus?.cost ?? 0))
      focus = { key, cost, window };
  }
  return { costs, focus };
}

export const settingOf = (
  records: ReadonlyMap<string, SavedRecord>,
  key: string,
): unknown => parsed(records.get(`setting/${key}`)?.data.value);
export const settingRecord = (key: string, value: unknown): SavedRecord => ({
  kind: 'setting',
  id: key,
  data: { key, value: JSON.stringify(value) },
});

/** The saved choice of puzzles; a choice never made is the default. */
export const puzzlesOf = (
  records: ReadonlyMap<string, SavedRecord>,
): PuzzleSettings =>
  puzzleSettingsSchema.parse({
    mix: settingOf(records, 'puzzle_mix'),
    difficulty: settingOf(records, 'puzzle_difficulty'),
  });

/** The account's practice at one moment. */
export type Practice = ReturnType<typeof practiceAt>;
export function practiceAt(
  library: Library,
  records: ReadonlyMap<string, SavedRecord>,
  now: Date,
) {
  const today = localDay(now);
  const games = new Map(library.games.map((game) => [game.key, game]));
  const cards = new Map<string, PracticePosition>();
  const threats = new Map<string, PracticePosition>();
  const answers: Answer[] = [];
  const threatAnswers: Answer[] = [];
  const families = new Set<string>();
  /** "Your move" questions answered, and the last day each was. */
  const moments = new Map<string, string>();
  let puzzles = 0;
  for (const { kind, id, data } of records.values()) {
    if (kind === 'puzzle_attempt') {
      if (
        data.source === 'knightly' &&
        localDay(new Date(String(data.attempted_at))) === today
      )
        puzzles++;
      if (data.family_game && data.success)
        families.add(
          positionKey(String(data.family_game), Number(data.family_ply)),
        );
      continue;
    }
    const game = games.get(String(data.game));
    if (!game) continue;
    const ply = Number(data.ply);
    const position = { key: positionKey(game.key, ply), game, ply };
    if (kind === 'mistake_card' || kind === 'threat_card')
      (kind === 'mistake_card' ? cards : threats).set(position.key, {
        ...position,
        data,
        due: data.due ? String(data.due) : null,
      });
    else if (kind === 'unannounced_answer') {
      const day = localDay(new Date(String(data.answered_at)));
      if (day > (moments.get(position.key) ?? ''))
        moments.set(position.key, day);
    } else if (kind === 'card_review' || kind === 'threat_review') {
      const at = String(data.reviewed_at);
      const day = localDay(new Date(at));
      (kind === 'card_review' ? answers : threatAnswers).push({
        ...position,
        at,
        day,
        data: { ...data, order: Number(id.split(':')[2]) || 0 },
      });
    }
  }
  // A new mistake is a card before it is first answered.
  for (const game of library.games)
    for (const ply of game.mistakes) {
      const key = positionKey(game.key, ply);
      if (!cards.has(key))
        cards.set(key, { key, game, ply, data: {}, due: null });
    }
  const inOrder = (a: Answer, b: Answer) =>
    a.at.localeCompare(b.at) || Number(a.data.order) - Number(b.data.order);
  answers.sort(inOrder);
  threatAnswers.sort(inOrder);

  const shown = [...cards.values()]
    .filter((card) => !card.data.suspended_at)
    .sort(newest);
  const unanswered = shown.filter((card) => !card.due);
  const keysOn = (list: Answer[], day: string) =>
    new Set(list.filter((answer) => answer.day === day).map(({ key }) => key));
  /** Positions first ever answered on `day`. */
  function introduced(list: Answer[], day: string) {
    const first = new Map<string, string>();
    for (const { key, day } of list) if (!first.has(key)) first.set(key, day);
    return [...first].filter(([, met]) => met === day).map(([key]) => key);
  }
  const holds = (card: Position, stability: number, days: number) => {
    const pattern = card.game.patterns[card.ply];
    return (
      stability >= days &&
      (!pattern || nameless.includes(pattern) || families.has(card.key))
    );
  };

  const saved = settingOf(records, 'review_pace') as keyof typeof PACES;
  const pace = PACES[saved] ?? PACES.standard;
  const extra = settingOf(records, 'extra_new_today') as
    | { day?: string; count?: number }
    | undefined;
  const extraNew = extra?.day === today ? Math.max(0, extra.count ?? 0) : 0;

  const leadSince = stamp(new Date(now.getTime() - LEAD_GAME_DAYS * DAY_MS));
  const lead = unanswered.find(
    (card) => (card.game.played_at ?? '') >= leadSince,
  )?.game;
  const { costs, focus } = trend(library.games, today);
  function inLearningOrder(list: PracticePosition[]) {
    const weak = weaknesses(library.games, today);
    const rates = [...weak.values()];
    const average = rates.length
      ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length
      : 1;
    const first: readonly string[] = focus ? skills[focus.key] : [];
    const ranks = new Map(
      list.map((card) => {
        const slip = card.game.slips.find(({ ply }) => ply === card.ply);
        const layer = slip?.layer ?? '';
        return [
          card,
          [
            card.game === lead ? 0 : 1,
            first.includes(layer) ? 0 : 1,
            slip?.kind === 'blunder' ? 0 : 1,
            -(costs.get(layer) ?? 0),
            weak.get(card.game.patterns[card.ply] ?? '') ?? average,
          ],
        ];
      }),
    );
    return [...list].sort((a, b) => {
      const other = ranks.get(b) ?? [];
      for (const [i, rank] of (ranks.get(a) ?? []).entries())
        if (rank !== other[i]) return rank - (other[i] ?? 0);
      return 0;
    });
  }

  /** The positions still to answer on `day`: due ones, then new ones. */
  function queue(day: string) {
    const done = keysOn(answers, day);
    const met = introduced(answers, day).length;
    const due = shown
      .filter((card) => card.due && card.due <= day && !done.has(card.key))
      .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''))
      .slice(0, Math.max(0, MAX_REVIEWS - (done.size - met)));
    const room = Math.max(0, pace + (day === today ? extraNew : 0) - met);
    const fresh = unanswered.filter((card) => !done.has(card.key));
    return [
      ...due,
      ...(day === today ? inLearningOrder(fresh) : fresh).slice(0, room),
    ];
  }
  const remaining = queue(today);

  /** Today's positions as the lesson asks them: the newest game's new ones,
   * the likeliest forgotten, then other new ones. */
  function lessonQueue() {
    const ranks = new Map(
      remaining.map((card) => {
        const memory = memoryOf(card.data);
        return [
          card,
          memory ? recall(memory, now) : card.game === lead ? -1 : 2,
        ];
      }),
    );
    return [...remaining].sort(
      (a, b) => (ranks.get(a) ?? 0) - (ranks.get(b) ?? 0),
    );
  }

  /** Threat questions asked on their own; a card asks its own. */
  const ownThreat = ({ key }: Position) => !cards.has(key);
  function threatQueue() {
    const done = keysOn(threatAnswers, today);
    const waiting = [...threats.values()]
      .filter(
        (item) =>
          (['calm', 'allows', 'vision'].includes(String(item.data.kind)) ||
            (item.data.kind === 'threat' && ownThreat(item))) &&
          !done.has(item.key),
      )
      .sort(newest);
    const due = waiting
      .filter((item) => item.due && item.due <= today)
      .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
    const fresh = waiting.filter((item) => !item.due);
    const calm = fresh.filter((item) => item.data.kind === 'calm');
    const asking = fresh.filter((item) => item.data.kind !== 'calm');
    const mixed: PracticePosition[] = [];
    while (asking.length || calm.length)
      mixed.push(...asking.splice(0, CALM_SHARE), ...calm.splice(0, 1));
    const met = introduced(threatAnswers, today).filter(
      (key) => !cards.has(key),
    ).length;
    return [
      ...due.slice(0, MAX_THREATS),
      ...mixed.slice(0, Math.max(0, NEW_THREATS - met)),
    ];
  }
  const asked = threatQueue();
  const cardsToday = keysOn(answers, today).size;
  const threatsToday = [...keysOn(threatAnswers, today)].filter(
    (key) => !cards.has(key),
  ).length;

  const stability = (card: PracticePosition) =>
    memoryOf(card.data)?.stability ?? 0;
  const mastered = shown.filter((card) =>
    holds(card, stability(card), MASTERED_DAYS),
  ).length;
  const unmet = shown.filter((card) => !card.data.reviews).length;
  /** Positions whose answer today took them past `days`. */
  const crossed = (days: number) =>
    new Set(
      answers
        .filter(
          (answer) =>
            answer.day === today &&
            Number(answer.data.stability_before ?? days) < days &&
            holds(answer, Number(answer.data.stability_after ?? 0), days),
        )
        .map(({ key }) => key),
    );
  const momentsToday = [...moments.values()].filter(
    (day) => day === today,
  ).length;
  /** A move of yours to ask about with no sign of what is there: positions
   * long remembered and moves you found, or a quiet one when none is left. */
  function nextMoment(): (Position & { kind: Moment }) | undefined {
    if (momentsToday >= MOMENTS) return;
    const rested = addDays(today, -REST_DAYS);
    const isRested = (key: string) => (moments.get(key) ?? '') < rested;
    const known = shown.find(
      (card) =>
        stability(card) >= MASTERED_DAYS &&
        card.game.mistakes.includes(card.ply) &&
        isRested(card.key),
    );
    if (known) return { ...known, kind: 'critical' };
    const recent = library.games.filter(
      (game) => game.rated && (game.played_at ?? '') >= since(today, 90),
    );
    for (const kind of ['critical', 'calm'] as const)
      for (const game of recent)
        for (const ply of game.moments[kind]) {
          const key = positionKey(game.key, ply);
          if (!cards.has(key) && isRested(key)) return { key, game, ply, kind };
        }
    return;
  }
  const moment = nextMoment();
  const others = threatsToday + momentsToday;
  const done = cardsToday + others;
  const total = done + remaining.length + asked.length + (moment ? 1 : 0);
  const watch = settingOf(records, 'extra_watch') as Watch | undefined;

  return {
    now,
    today,
    cards,
    threats,
    families,
    focus: focus ?? null,
    pace,
    extraNew,
    remaining,
    lessonQueue,
    asked,
    /** A question on taking loose pieces, for a post taught by them. */
    looseItem() {
      const done = keysOn(threatAnswers, today);
      const waiting = [...threats.values()]
        .filter(({ key, data }) => data.kind === 'vision' && !done.has(key))
        .sort(newest);
      const [due] = waiting
        .filter((item) => item.due && item.due <= today)
        .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
      const met = introduced(threatAnswers, today).length;
      return (
        due ??
        (met < NEW_THREATS + LOOSE_THREATS
          ? waiting.find((item) => !item.due)
          : undefined)
      );
    },
    moment,
    momentAnswered: (key: string) => moments.get(key) === today,
    answers,
    /** Whether the day's graded answer to this position is already saved. */
    answered: (kind: 'card' | 'threat', key: string) =>
      keysOn(kind === 'card' ? answers : threatAnswers, today).has(key),
    /** The day's first answer to a card, and whether a retry solved it. */
    first: (key: string) =>
      answers.find((answer) => answer.key === key && answer.day === today),
    holds,
    stopped: crossed(STOPPED_DAYS),
    masteredToday: crossed(MASTERED_DAYS).size,
    counts: {
      total: shown.length,
      mastered,
      learning: shown.length - mastered - unmet,
      new: unmet,
    },
    suspended: cards.size - shown.length,
    day: { done, total },
    // Puzzles fill every place your own positions leave.
    lesson: { done: Math.min(done + puzzles, GOAL), total: GOAL },
    puzzles: { done: puzzles, session: PUZZLES, available: true },
    /** Answers so far today, as an extra lesson counts its own from. */
    progress: { cards: cardsToday, others, puzzles },
    watch: watch?.day === today ? watch : undefined,
    /** The newest positions no lesson has held, for an extra lesson. */
    unseen: unanswered.filter((card) => !card.data.reviews),
    learnMore: remaining.length ? 0 : Math.min(pace, unanswered.length),
    tomorrow: queue(addDays(today, 1)).length,
    results(): Deck['results'] {
      const seen = new Map<string, Deck['results'][number]>();
      for (const { key, game, ply, day, data } of answers) {
        if (day !== today) continue;
        const earlier = seen.get(key);
        if (earlier) {
          if (data.solved && earlier.mark === 'missed') earlier.mark = 'helped';
          continue;
        }
        const rating = data.rating ?? (data.correct ? 'good' : 'again');
        seen.set(key, {
          game_id: game.id,
          ply,
          pattern: game.patterns[ply] ?? null,
          correct: !!data.correct,
          mark:
            rating === 'good' || rating === 'easy'
              ? 'found'
              : rating === 'hard'
                ? 'good'
                : data.solved
                  ? 'helped'
                  : 'missed',
          san: String(data.san ?? ''),
          opponent: game.opponent,
          due: cards.get(key)?.due ?? null,
          stopped: crossed(STOPPED_DAYS).has(key),
        });
      }
      return [...seen.values()];
    },
  };
}

/** The card's memory and day after `rating`. The spread of its interval comes
 * from the card and its review count, so the day shown before an answer is
 * the day the answer saves. */
export function nextReview(
  { key, data }: Pick<PracticePosition, 'key' | 'data'>,
  rating: Rating,
  now: Date,
  spread = true,
) {
  const seed = `${key}:${Number(data.reviews ?? 0)}`;
  const { memory, days } = schedule(
    memoryOf(data),
    rating,
    now,
    spread ? () => (gameId(seed) - 1) / 2 ** 53 : null,
  );
  const due = new Date(now.getTime() + days * DAY_MS);
  return { memory, due: localDay(due), at: due };
}

/** The records an answer changes: the position's schedule, and the answer. */
export function answerRecords(
  practice: Practice,
  kind: 'card' | 'threat',
  position: PracticePosition,
  rating: Rating,
  answer: Data,
  now: Date,
): [SavedRecord, SavedRecord] {
  const { key, game, ply, data } = position;
  const next = nextReview(position, rating, now);
  const at = stamp(now);
  const saved = parsed(data.fsrs) as Data | undefined;
  const where = { game: game.key, ply };
  const updated: Data = {
    step: 0,
    added_at: at,
    ...data,
    ...where,
    due: next.due,
    reviews: Number(data.reviews ?? 0) + 1,
    lapses: Number(data.lapses ?? 0) + (rating === 'again' ? 1 : 0),
    fsrs: {
      ...saved,
      state: 2,
      step: null,
      stability: next.memory.stability,
      difficulty: next.memory.difficulty,
      due: next.at.toISOString(),
      last_review: next.memory.reviewedAt,
    },
  };
  const event: Data = { ...where, reviewed_at: at, rating, ...answer };
  if (kind === 'card') {
    updated.last_reviewed_at = at;
    if (practice.holds(position, next.memory.stability, STOPPED_DAYS))
      updated.mastered_at ??= at;
    event.stability_before = memoryOf(data)?.stability ?? 0;
    event.stability_after = next.memory.stability;
  }
  return [
    {
      kind: kind === 'card' ? 'mistake_card' : 'threat_card',
      id: key,
      data: updated,
    },
    // One graded answer a day on any device, however often it is sent.
    {
      kind: kind === 'card' ? 'card_review' : 'threat_review',
      id: `${key}/${practice.today}`,
      data: event,
    },
  ];
}
