import { Chess } from 'chess.js';
import { captures, tryUci } from '../../chess/line-captures';
import { passedFen } from '../../chess/move';
import { winPct } from '../../chess/win-pct';
import { posts } from '../curriculum';
import { getStockfish } from '../engine/stockfish';
import type { Rating } from '../fsrs';
import {
  difficultyFor,
  type PointsKind,
  pointsFor,
  type ScoredAnswer,
  totalOf,
} from '../lesson-points';
import { gradeLocally, trustedLine } from '../local-grade';
import { type Job, jobsAt, puzzleChoice } from '../puzzle-settings';
import { lineKey, loadPuzzles, servedPuzzle } from '../puzzles';
import { dayLogOf } from '../saved-day-log';
import {
  dayEnd,
  localDay,
  savedDays,
  stamp,
  streakDays,
  streakOf,
} from '../saved-days';
import {
  type GameFacts,
  type Library,
  parsed,
  positionsBefore,
  type SavedGame,
  type SavedMove,
} from '../saved-games';
import { introOf, type Lessons, lessonsAt, levelOf } from '../saved-lessons';
import {
  isPerfectDay,
  PUZZLE_RETRY,
  pointsTotals,
  puzzleSites,
} from '../saved-points';
import {
  answerRecords,
  memoryOf,
  nextReview,
  type Practice,
  type PracticePosition,
  positionKey,
  practiceAt,
  puzzlesOf,
  settingRecord,
  type Watch,
} from '../saved-practice';
import { puzzleTries } from '../saved-progress';
import type { SavedRecords } from '../saved-records';
import { ApiError } from './api-error';
import type { ApiClient } from './client';
import {
  type AnswerInput,
  answerSchema,
  type CardFeedback,
  cardFeedbackResponseSchema,
  type Deck,
  deckSchema,
  hintSchema,
  lessonIntroSchema,
  type PracticeResult,
  type PracticeStep,
  type PuzzleAnswerInput,
  stepSchema,
  suspendedCardsSchema,
  type UnannouncedAnswerInput,
} from './practice-contract';
import type { SavedRecord } from './record-sync';
import { finishReviewSchema } from './review-contract';
import {
  type ThreatItem,
  threatAnswerSchema,
  threatItemSchema,
} from './threat-contract';
import {
  dailyReviewSchema,
  dayLogSchema,
  streakDaysSchema,
  watchSchema,
} from './today-contract';

/** First moves are judged as deep as the prepared grades were. */
const JUDGE_DEPTH = 14;
const GOOD_DROP = 2;
const HARD_DROP = 5;
/** An answer this quick for each move of its line is Easy. */
const EASY_SECONDS = 10;
const MASTERED_DAYS = 60;
/** A position missed this often opens with what to look at first. */
const LEECH_LAPSES = 4;
const NEW_GAME_DAYS = 3;
/** What the first answer at a position earned. */
const earnedBy = (
  kind: PointsKind,
  body: Omit<ScoredAnswer, 'kind' | 'outcome' | 'seconds'> & {
    hinted?: boolean;
    seconds?: number | null;
  },
  result: { correct: boolean },
) =>
  totalOf(
    pointsFor({
      kind,
      outcome: !result.correct ? 'none' : body.hinted ? 'helped' : 'clean',
      run: body.run,
      difficulty: body.difficulty,
      seconds: body.seconds ?? undefined,
    }),
  );
const retryPoints = totalOf(pointsFor({ kind: 'puzzle', outcome: 'helped' }));
const ratings = ['again', 'hard', 'good', 'easy'] as const;

type Threat = ThreatItem['threats'][number];
type Found = { library: Library; facts: GameFacts; game: SavedGame };
/** A position as it is asked: the board, its solution and prepared grades. */
type Exercise = {
  game: SavedGame;
  move: SavedMove & { best_uci: string };
  fen: string;
  before: string | null;
  line: string[];
  feedback: CardFeedback | null;
};

const refuse = (message: string, status: number) =>
  new ApiError('validation', message, status);

function exerciseOf(game: SavedGame, ply: number): Exercise | undefined {
  const move = game.moves?.[ply - 1];
  const fens = positionsBefore(game);
  const fen = fens[ply - 1];
  if (!fen || !move?.best_uci) return;
  const { best_uci, practice_line, practice_grades } = move;
  // Prepared practice counts only for this exact position and best move.
  const line = practice_line?.fen === fen ? practice_line.moves : [];
  const feedback = cardFeedbackResponseSchema.parse({
    feedback:
      practice_grades?.fen === fen &&
      practice_grades.grades[best_uci] === 'best'
        ? practice_grades
        : null,
  }).feedback;
  return {
    game,
    move: { ...move, best_uci },
    fen,
    before: fens[ply - 2] ?? null,
    line: (line[0] === best_uci && trustedLine(fen, line)) || [best_uci],
    feedback,
  };
}

const keyOf = ({ fen, line }: Exercise) => lineKey(fen, line);

/** How good a first move is that nobody graded before, from the engine. */
async function judge(
  { fen, move }: Exercise,
  uci: string,
): Promise<NonNullable<CardFeedback['grades']>[string]> {
  const board = new Chess(fen);
  if (!tryUci(board, uci) || move.eval_before === undefined) return 'wrong';
  const mover = fen.split(' ')[1] === 'w' ? 1 : -1;
  let after = 0;
  if (!board.isStalemate() && !board.isInsufficientMaterial()) {
    const { lines } = await getStockfish()
      .search({ fen: board.fen(), limit: { depth: JUDGE_DEPTH } })
      .catch(() => ({ lines: [] }));
    const score = lines[0]?.score;
    // Never record a failed search as a wrong answer.
    if (!score)
      throw new ApiError(
        'server',
        'Could not check this move. Try again.',
        503,
      );
    // The search speaks for the opponent, who is to move.
    after =
      score.type === 'mate' ? (score.value > 0 ? -10000 : 10000) : -score.value;
  }
  const drop = winPct(mover * move.eval_before) - winPct(after);
  return drop <= GOOD_DROP ? 'excellent' : drop <= HARD_DROP ? 'good' : 'wrong';
}

/** The threats of a question in full: some are saved as a bare move. */
function threatsOf(fen: string, data: SavedRecord['data']): Threat[] {
  const saved = (parsed(data.threats) ?? []) as (Partial<Threat> & {
    uci: string;
  })[];
  return saved.flatMap((threat) => {
    if (threat.san) return [threat as Threat];
    const move = tryUci(new Chess(fen), threat.uci);
    if (!move) return [];
    const { gained } = captures(new Chess(fen), [threat.uci], 1);
    return [
      {
        uci: threat.uci,
        san: move.san,
        line: [threat.uci],
        net: gained[move.color],
        mate: null,
      },
    ];
  });
}
const afterMove = (fen: string, uci: string) => {
  const board = new Chess(fen);
  return tryUci(board, uci) ? board.fen() : undefined;
};

/** A threat question as the app asks it, or undefined when it cannot be. */
function threatItem(
  { game: facts, ply, data }: PracticePosition,
  game: SavedGame,
): ThreatItem | undefined {
  const move = game.moves?.[ply - 1];
  const fens = positionsBefore(game);
  const fen = fens[ply - 1];
  if (!move || !fen) return;
  const { kind } = data;
  // What your move allowed is asked from the position after it.
  const asked = kind === 'allows' ? afterMove(fen, move.uci) : fen;
  if (!asked) return;
  const answered = kind === 'allows' || kind === 'vision';
  const item = threatItemSchema.safeParse({
    game_id: facts.id,
    ply,
    kind,
    color: move.color,
    fen_before: asked,
    prev_uci:
      kind === 'allows' ? move.uci : (game.moves?.[ply - 2]?.uci ?? null),
    fen_prev: kind === 'allows' ? fen : (fens[ply - 2] ?? null),
    threats: threatsOf(answered ? asked : passedFen(asked), data),
    opponent: facts.opponent,
    played_at: facts.played_at,
    speed: facts.speed,
    played_san: move.san,
    best_san: move.best_san ?? null,
    grades:
      kind === 'threat'
        ? (exerciseOf(game, ply)?.feedback?.grades ?? null)
        : null,
  });
  return item.success ? item.data : undefined;
}

/** Practice, streaks and game reviews, answered and saved on this device. */
export function createSavedPractice(
  records: SavedRecords,
  answer: <T>(work: () => Promise<T>, signal?: AbortSignal) => Promise<T>,
  find: (id: number) => Promise<Found>,
) {
  /** Edits run one at a time, so each sees what the last one saved. */
  let last: Promise<unknown> = Promise.resolve();
  function edit<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const next = last.then(() => answer(work, signal));
    last = next.catch(() => {});
    return next;
  }
  const load = async (now = new Date()) =>
    practiceAt(await records.library(), await records.all(), now);
  /** The practice, with what the course asks next. */
  async function loadLessons() {
    const [library, all] = [await records.library(), await records.all()];
    const practice = practiceAt(library, all, new Date());
    return {
      practice,
      lessons: lessonsAt(library, all, practice, await loadPuzzles()),
    };
  }
  const days = async () => savedDays((await records.all()).values());

  function onDay(practice: Practice, expected?: string | null) {
    if (expected && expected !== practice.today)
      throw refuse(
        'A new review day has started. Reopen this position before answering.',
        409,
      );
  }

  /** The newest analyzed game not reviewed yet, while it is still news. */
  async function newGames(now: Date) {
    const { games, reviews } = await records.library();
    const reviewed = games.find((game) => reviews.has(game.key))?.played_at;
    const recent = stamp(new Date(now.getTime() - NEW_GAME_DAYS * 86_400_000));
    const since = reviewed && reviewed > recent ? reviewed : recent;
    return games.filter(
      (game) =>
        game.analysed &&
        !reviews.has(game.key) &&
        (game.played_at ?? '') > since,
    );
  }

  /** Saves what today has finished, which nothing later undoes, and returns
   * the day's plan. */
  async function recordDay(practice: Practice) {
    const { today, now, day, lesson, puzzles } = practice;
    const { reviews } = await records.library();
    const reviewed = [...reviews.values()].some(
      ({ reviewed_at }) => localDay(new Date(reviewed_at)) === today,
    );
    const fresh = await newGames(now);
    const positions = day.total > 0 && day.done >= day.total;
    const plan = [
      ...(fresh.length || reviewed
        ? [{ kind: 'game' as const, done: reviewed }]
        : []),
      ...(day.total
        ? [
            {
              kind: 'positions' as const,
              done: positions,
              count: day.done,
              total: day.total,
            },
          ]
        : []),
      {
        kind: 'puzzles' as const,
        done: puzzles.done >= puzzles.session,
        count: Math.min(puzzles.done, puzzles.session),
        total: puzzles.session,
      },
    ];
    const all = await records.all();
    const old = all.get(`day/${today}`)?.data;
    const flags = {
      // A game review keeps only a day that has no lesson.
      game: !!old?.game || (reviewed && !lesson.total),
      goal: !!old?.goal || (lesson.total > 0 && lesson.done >= lesson.total),
      positions: !!old?.positions || positions,
      puzzles: !!old?.puzzles || puzzles.done >= puzzles.session,
      planned: plan.length,
      ...(lesson.total > 0 &&
        lesson.done >= lesson.total &&
        isPerfectDay(all, today) && { perfect: true }),
    };
    if (
      !old ||
      Object.entries(flags).some(([name, value]) => old[name] !== value)
    )
      await records.change([
        {
          kind: 'day',
          id: today,
          data: { day: today, rescue: false, ...old, ...flags },
        },
      ]);
    return { plan, fresh };
  }

  async function cardOf(practice: Practice, card: PracticePosition) {
    const game = await records.game(card.game.key);
    const exercise = game && exerciseOf(game, card.ply);
    if (!exercise) return;
    const { move, fen, before, line, feedback } = exercise;
    const { now, holds } = practice;
    const threat = practice.threats.get(card.key);
    const threats =
      threat?.data.kind === 'threat'
        ? threatsOf(passedFen(fen), threat.data)
        : [];
    const lapses = Number(card.data.lapses ?? 0);
    const served = deckSchema.shape.card.safeParse({
      game_id: card.game.id,
      ply: card.ply,
      reviews: Number(card.data.reviews ?? 0),
      lapses,
      leech: lapses >= LEECH_LAPSES,
      fen_before: fen,
      fen_prev: before,
      prev_uci: game.moves?.[card.ply - 2]?.uci ?? null,
      color: move.color,
      san: move.san,
      uci: move.uci,
      move_number: move.move_number ?? Math.ceil(card.ply / 2),
      classification: move.classification ?? 'mistake',
      opponent: card.game.opponent,
      played_at: card.game.played_at,
      speed: card.game.speed,
      pattern: card.game.patterns[card.ply] ?? null,
      pattern_side: card.game.sides[card.ply] ?? null,
      line_key: keyOf(exercise),
      line,
      feedback,
      threat: threats.length ? { threats } : null,
      mastered: holds(card, memoryOf(card.data)?.stability ?? 0, MASTERED_DAYS),
      next: Object.fromEntries(
        ratings.map((rating) => {
          const { due, memory } = nextReview(card, rating, now);
          return [
            rating,
            { due, mastered: holds(card, memory.stability, MASTERED_DAYS) },
          ];
        }),
      ),
    });
    return served.success ? served.data : undefined;
  }

  const answeredIn = ({ progress }: Practice, from: Watch) =>
    progress.cards -
    from.cards +
    progress.others -
    from.others +
    progress.puzzles -
    from.puzzles;
  const isFinished = (practice: Practice, watch: Watch) =>
    watch.total > 0 && answeredIn(practice, watch) >= watch.total;

  /** The first of these threat questions that can be asked. */
  async function askThreat(positions: PracticePosition[]) {
    for (const position of positions) {
      const game = await records.game(position.game.key);
      const item = game && threatItem(position, game);
      if (item) return { threat_item: item, mode: 'defend' as const };
    }
    return;
  }
  async function askMoment({ moment }: Practice) {
    const game = moment && (await records.game(moment.game.key));
    const exercise = game && exerciseOf(game, moment.ply);
    if (!moment || !exercise) return;
    const { move, fen, before, feedback } = exercise;
    const line = [move.best_uci];
    const item = deckSchema.shape.unannounced_item.safeParse({
      game_id: moment.game.id,
      ply: moment.ply,
      reviews: 0,
      fen_before: fen,
      fen_prev: before,
      prev_uci: game.moves?.[moment.ply - 2]?.uci ?? null,
      color: move.color,
      san: move.san,
      uci: move.uci,
      move_number: move.move_number ?? Math.ceil(moment.ply / 2),
      classification: move.classification ?? 'good',
      opponent: moment.game.opponent,
      played_at: moment.game.played_at,
      speed: moment.game.speed,
      pattern: null,
      line,
      line_key: lineKey(fen, line),
      feedback,
      unannounced: moment.kind,
    });
    return item.success && item.data
      ? { unannounced_item: item.data, mode: 'unannounced' as const }
      : undefined;
  }
  /** A due position; an extra lesson goes on with new ones. */
  async function askOwn(practice: Practice, extra: boolean) {
    for (const position of [
      ...practice.lessonQueue(),
      ...(extra ? practice.unseen : []),
    ]) {
      const card = await cardOf(practice, position);
      if (card) return { card };
    }
    return;
  }
  /** A Lichess puzzle like a position just met; in an extra lesson, also like
   * one you hold. */
  function askLike(lessons: Lessons, extra: boolean) {
    const found =
      lessons.familyDue() ?? (extra ? lessons.familyHeld() : undefined);
    return (
      found && {
        puzzle: {
          ...servedPuzzle(found.puzzle),
          family: {
            game_id: found.card.game.id,
            ply: found.card.ply,
            defends: found.defends,
          },
        },
        mode: 'volume' as const,
      }
    );
  }

  /** The item for a place in the lesson: the puzzle mix gives each place its
   * job, and when that has nothing left another takes it. */
  async function pick(
    practice: Practice,
    lessons: Lessons,
    place: number,
    extra: boolean,
  ) {
    const { mix } = puzzlesOf(await records.all());
    // A post taught by your own loose pieces moves on by nothing else.
    const askLoose = async () => {
      const loose = lessons.fromGames && practice.looseItem();
      return loose ? askThreat([loose]) : undefined;
    };
    const jobs: Record<Job, () => unknown> = {
      look: async () =>
        (mix === 'games' && (await askLoose())) || askThreat(practice.asked),
      games: () => askOwn(practice, extra),
      move: () => askMoment(practice),
      idea: async () => {
        const item =
          (mix !== 'lichess' && (await askLoose())) || lessons.idea();
        return item && { ...item, intro: lessons.intro() };
      },
      review: () => lessons.earlier(),
      like: () => askLike(lessons, extra),
    };
    for (const job of jobsAt(mix, place)) {
      const item = await jobs[job]();
      if (item) return item;
    }
    return;
  }

  async function serve(mode: 'lesson' | 'extra' | 'challenge'): Promise<Deck> {
    const { practice, lessons } = await loadLessons();
    const { today, lesson, counts, watch } = practice;
    if (mode === 'extra' && !watch)
      throw refuse('Finish today’s lesson first.', 409);
    const test = mode === 'challenge' ? lessons.testNow() : undefined;
    if (mode === 'challenge' && !test)
      throw refuse('Start a test of this post first.', 409);
    const extra = mode === 'extra' ? watch : undefined;
    const done = extra ? answeredIn(practice, extra) : lesson.done;
    let total = extra ? extra.total : lesson.total;
    const theme = puzzleChoice(extra?.theme);
    const themed = theme && done < total ? lessons.onTheme(theme) : undefined;
    const item = test
      ? test.puzzle && { puzzle: test.puzzle, mode: 'challenge' as const }
      : themed
        ? { puzzle: themed.puzzle, mode: 'theme' as const }
        : done < total && (await pick(practice, lessons, done, !!extra));
    const saves = [...lessons.saves, ...(test?.saves ?? [])];
    if (extra && !item && done < total) {
      // Nothing is left to serve, so the extra lesson ends where it is.
      total = Math.max(0, done);
      saves.push(settingRecord('extra_watch', { ...extra, total }));
    }
    if (saves.length) await records.change(saves);
    const library = await records.library();
    const { games } = library;
    const analyzed = games.filter((game) => game.analysed).length;
    const all = await records.all();
    const deck = deckSchema.parse({
      server_day: today,
      ...counts,
      suspended: practice.suspended,
      today: practice.day,
      lesson,
      ward: lessons.ward,
      card: null,
      ...(item || {}),
      perfect: !!all.get(`day/${today}`)?.data.perfect,
      challenge: test?.progress,
      games: { analyzed, pending: games.length - analyzed },
      results: practice.results().slice(extra?.cards ?? 0),
      puzzles: practice.puzzles,
      puzzle_results: puzzleTries(await records.all())
        .filter(({ own, at }) => own && localDay(new Date(at)) === today)
        .map(({ id, correct, rating, themes }) => ({
          id,
          correct,
          rating: rating || null,
          themes,
        }))
        .slice(extra?.puzzles ?? 0),
      ...(extra && {
        extra: {
          done: Math.min(done, total),
          total,
          kept: extra.kept + (total > 0 && done >= total ? 1 : 0),
          theme: theme && {
            name: theme.label,
            opening: !!theme.openings,
            left: !themed ? 'none' : themed.near ? 'near' : 'far',
          },
        },
      }),
    });
    const { puzzle } = deck;
    if (!puzzle) return deck;
    const difficulty = difficultyFor(puzzle.rating, levelOf(library, all));
    return { ...deck, puzzle: { ...puzzle, difficulty } };
  }

  const cardAt = (practice: Practice, facts: GameFacts, ply: number) => {
    const card = practice.cards.get(positionKey(facts.key, ply));
    if (!card) throw refuse('No card for that position.', 404);
    return card;
  };
  const changed = () =>
    refuse('This position changed. Reopen it before answering.', 409);

  /** Grades an answer. The day's first finished one schedules the card; later
   * ones only say how good they are, and that a miss was then solved. */
  async function grade(body: AnswerInput): Promise<PracticeStep> {
    const { facts, game } = await find(body.game_id);
    const practice = await load();
    onDay(practice, body.expected_day);
    const card = cardAt(practice, facts, body.ply);
    const whole = exerciseOf(game, body.ply);
    if (!whole) throw refuse('No card for that position.', 404);
    if (body.line_key && body.line_key !== keyOf(whole)) throw changed();
    // A lone move is graded against the solution's first move only.
    const exercise = body.moves
      ? whole
      : { ...whole, line: whole.line.slice(0, 1) };
    const moves = body.moves ?? [body.uci ?? ''];
    const { fen, line, feedback } = exercise;
    const first = moves[0] ?? '';
    const local = (grades: CardFeedback['grades']) =>
      gradeLocally({
        fen,
        line,
        moves,
        hinted: !!body.hinted,
        kind: 'card',
        grades,
      });
    let result = local(feedback?.grades ?? {});
    if (!result && moves.length === 1)
      result = local({ [first]: await judge(exercise, first) });
    if (!result) throw changed();
    if (result.status === 'continue') return stepSchema.parse(result);

    const seconds = body.seconds ?? Number.POSITIVE_INFINITY;
    const quick = seconds <= EASY_SECONDS * (result.step + 1);
    const exact = moves.at(-1) === result.best_uci;
    const { now } = practice;
    let rating: Rating | null = null;
    let { due, data } = card;
    const earlier = practice.first(card.key);
    if (!earlier) {
      rating =
        result.rating === 'good' && exact && quick ? 'easy' : result.rating;
      const edits = answerRecords(
        practice,
        'card',
        card,
        rating ?? 'again',
        {
          san: exercise.move.san,
          answer_uci: moves.at(-1),
          correct: result.correct && !body.hinted,
          quality: result.quality,
          solved: result.correct,
          moves: moves.join(' '),
          line_key: keyOf(exercise),
          points: earnedBy('mistake', body, result),
        },
        now,
      );
      await records.change(edits);
      data = edits[0].data;
      due = String(data.due);
    } else if (result.correct && !body.redo && !earlier.data.solved)
      // Answers are never rewritten, so solving a miss is an event of its own.
      await records.change([
        {
          kind: 'card_review',
          id: `${card.key}/${practice.today}/retry`,
          data: {
            game: facts.key,
            ply: body.ply,
            reviewed_at: stamp(now),
            answer_uci: moves.at(-1),
            correct: false,
            solved: true,
            points: retryPoints,
          },
        },
      ]);
    await recordDay(await load());
    const graded: PracticeResult = {
      ...result,
      rating,
      due,
      mastered: practice.holds(
        card,
        memoryOf(data)?.stability ?? 0,
        MASTERED_DAYS,
      ),
      explanation:
        result.status === 'failed' && moves.length === 1
          ? (feedback?.explanations?.[first] ?? null)
          : null,
      why: feedback?.why ?? null,
      candidates: feedback?.candidates ?? null,
    };
    return stepSchema.parse(graded);
  }

  async function hint(
    id: number,
    ply: number,
    moves: readonly string[] = [],
    key?: string | null,
  ) {
    const { game } = await find(id);
    const exercise = exerciseOf(game, ply);
    if (!exercise) throw refuse('No card for that position.', 404);
    return hintIn(exercise.fen, exercise.line, moves, key);
  }
  function hintIn(
    fen: string,
    line: readonly string[],
    moves: readonly string[],
    key?: string | null,
  ) {
    const best = line[moves.length];
    if (
      (key && key !== lineKey(fen, line)) ||
      !best ||
      moves.some((uci, index) => uci !== line[index])
    )
      throw changed();
    return hintSchema.parse({ best_uci: best, from: best.slice(0, 2) });
  }

  async function puzzleAt(body: { id: string }) {
    const puzzle = (await loadPuzzles()).byId.get(body.id);
    if (!puzzle)
      throw refuse('This puzzle is no longer here. Go on to the next.', 404);
    return servedPuzzle(puzzle);
  }
  /** Grades a puzzle; only its first finished try, on any device, is kept. */
  async function gradePuzzle(body: PuzzleAnswerInput): Promise<PracticeStep> {
    const { id, fen_before, line, line_key, rating, themes } =
      await puzzleAt(body);
    if (body.line_key && body.line_key !== line_key) throw changed();
    const { practice, lessons } = await loadLessons();
    onDay(practice, body.expected_day);
    const result = gradeLocally({
      fen: fen_before,
      line,
      moves: body.moves,
      hinted: !!body.hinted,
      kind: 'puzzle',
    });
    if (!result) throw changed();
    if (result.status === 'continue') return stepSchema.parse(result);
    const all = await records.all();
    const tried = [...all.values()].find(
      ({ kind, data }) =>
        kind === 'puzzle_attempt' &&
        data.source === 'knightly' &&
        data.puzzle_id === id,
    );
    if (tried && result.correct && !tried.data.success && !tried.data.points)
      await records.change([
        {
          kind: 'puzzle_attempt',
          id: `knightly/${id}/retry`,
          data: {
            source: PUZZLE_RETRY,
            puzzle_id: id,
            attempted_at: stamp(practice.now),
            success: true,
            points: retryPoints,
          },
        },
      ]);
    if (!body.redo && !tried) {
      const like = [lessons.familyDue(), practice.watch && lessons.familyHeld()]
        .flatMap((found) => found || [])
        .find(({ puzzle }) => puzzle.id === id)?.card;
      await records.change([
        {
          kind: 'puzzle_attempt',
          id: `knightly/${id}`,
          data: {
            source: 'knightly',
            puzzle_id: id,
            attempted_at: stamp(practice.now),
            success: result.correct && !body.hinted,
            puzzle_rating: rating,
            themes: JSON.stringify(themes),
            points: earnedBy('puzzle', body, result),
            ...(like && { family_game: like.game.key, family_ply: like.ply }),
          },
        },
      ]);
      await recordDay(await load());
    }
    return stepSchema.parse({ ...result, rating: null });
  }

  /** Grades a "Your move" answer, which is never scheduled. */
  async function gradeMoment(
    body: UnannouncedAnswerInput,
  ): Promise<PracticeStep> {
    const { facts, game } = await find(body.game_id);
    const practice = await load();
    onDay(practice, body.expected_day);
    const { ply } = body;
    const exercise = exerciseOf(game, ply);
    const kind = facts.moments.calm.includes(ply)
      ? 'calm'
      : facts.moments.critical.includes(ply) || facts.mistakes.includes(ply)
        ? 'critical'
        : undefined;
    if (!exercise || !kind) throw refuse('No question on that move.', 404);
    const { fen, move, feedback } = exercise;
    const [first = ''] = body.moves;
    const local = (grades: CardFeedback['grades']) =>
      gradeLocally({
        fen,
        line: [move.best_uci],
        moves: body.moves,
        hinted: !!body.hinted,
        kind: 'card',
        grades,
      });
    const result =
      local(feedback?.grades ?? {}) ??
      local({ [first]: await judge(exercise, first) });
    if (!result || result.status === 'continue') throw changed();
    const key = positionKey(facts.key, ply);
    const id = `${key}/${practice.today}`;
    const earlier = (await records.all()).get(`unannounced_answer/${id}`)?.data;
    if (earlier && result.correct && !earlier.correct && !earlier.points)
      await records.change([
        {
          kind: 'unannounced_answer',
          id: `${id}/retry`,
          data: {
            game: facts.key,
            ply,
            // Not `critical` or `calm`: Progress counts first tries at those.
            kind: 'retry',
            answer_uci: first,
            correct: false,
            solved: true,
            answered_at: stamp(practice.now),
            points: retryPoints,
          },
        },
      ]);
    if (!practice.momentAnswered(key)) {
      await records.change([
        {
          kind: 'unannounced_answer',
          id,
          data: {
            game: facts.key,
            ply,
            kind,
            answer_uci: first,
            correct: result.correct && !body.hinted,
            answered_at: stamp(practice.now),
            points: earnedBy('question', body, result),
          },
        },
      ]);
      await recordDay(await load());
    }
    return stepSchema.parse({
      ...result,
      rating: null,
      explanation: feedback?.explanations?.[first] ?? null,
      why: feedback?.why ?? null,
      candidates: feedback?.candidates ?? null,
    });
  }
  function lessonAt(key: string) {
    const lesson = posts
      .flatMap(({ lessons }) => lessons)
      .find((other) => other.key === key);
    if (!lesson) throw refuse('No such lesson.', 404);
    return lesson;
  }

  const hide = (id: number, ply: number, hidden: SavedRecord['data']) =>
    edit(async () => {
      const { facts } = await find(id);
      const { cards, now } = await load();
      const key = positionKey(facts.key, ply);
      const card = cards.get(key);
      if (!card) throw refuse('No such position in your deck.', 404);
      const { suspended_at, suspend_reason, ...data } = card.data;
      const suspended = 'suspend_reason' in hidden;
      // Hiding a hidden position keeps when and why it was first hidden.
      if (!suspended || !suspended_at)
        await records.change([
          {
            kind: 'mistake_card',
            id: key,
            data: {
              step: 0,
              reviews: 0,
              lapses: 0,
              added_at: stamp(now),
              ...data,
              game: facts.key,
              ply,
              ...hidden,
            },
          },
        ]);
      return { suspended };
    });

  return {
    deck: (signal, mode = 'lesson') => edit(() => serve(mode), signal),
    startChallenge: (signal) =>
      edit(async () => {
        const saves = (await loadLessons()).lessons.openTest();
        if (saves.length) await records.change(saves);
        return serve('challenge');
      }, signal),
    lessonIntro: (key, signal) =>
      answer(async () => {
        const lesson = lessonAt(key);
        return lessonIntroSchema.parse(introOf(await loadPuzzles(), lesson));
      }, signal),
    lessonIntroduced: (key, signal) =>
      edit(async () => {
        lessonAt(key);
        const saves = (await loadLessons()).lessons.introduced(key);
        if (saves.length) await records.change(saves);
        return { introduced: true };
      }, signal),
    puzzleAnswer: (body, signal) => edit(() => gradePuzzle(body), signal),
    puzzleHint: (body, signal) =>
      answer(async () => {
        const { fen_before, line } = await puzzleAt(body);
        return hintIn(fen_before, line, body.moves ?? [], body.line_key);
      }, signal),
    unannouncedAnswer: (body, signal) => edit(() => gradeMoment(body), signal),
    extraWatch: (signal, chosen) =>
      edit(async () => {
        const { practice, lessons } = await loadLessons();
        const { today, lesson, watch, progress } = practice;
        const theme = puzzleChoice(chosen)?.value ?? null;
        if (!lesson.total || lesson.done < lesson.total)
          throw refuse('Finish today’s lesson first.', 409);
        if (!watch?.total || isFinished(practice, watch))
          await records.change([
            // The finished one goes on the path before it is replaced.
            ...lessons.saves,
            settingRecord('extra_watch', {
              day: today,
              ...progress,
              total: lesson.total,
              kept: watch ? watch.kept + (watch.total ? 1 : 0) : 0,
              theme,
            }),
          ]);
        else if ((watch.theme ?? null) !== theme)
          await records.change([
            settingRecord('extra_watch', { ...watch, theme }),
          ]);
        return serve('extra');
      }, signal),
    answerLine: (body, signal) => edit(() => grade(body), signal),
    answer: (body, signal) =>
      edit(async () => answerSchema.parse(await grade(body)), signal),
    lineHint: (body, signal) =>
      answer(
        () => hint(body.game_id, body.ply, body.moves ?? [], body.line_key),
        signal,
      ),
    hint: (id, ply, signal) => answer(() => hint(id, ply), signal),
    cardFeedback: (id, ply, signal) =>
      answer(async () => {
        const { game } = await find(id);
        return exerciseOf(game, ply)?.feedback ?? null;
      }, signal),
    threatAnswer: (body, signal) =>
      edit(async () => {
        const { facts, game } = await find(body.game_id);
        const practice = await load();
        onDay(practice, body.expected_day);
        const position = practice.threats.get(positionKey(facts.key, body.ply));
        const fen = positionsBefore(game)[body.ply - 1];
        const played = game.moves?.[body.ply - 1]?.uci ?? '';
        if (!position || !fen || position.data.kind === 'skip')
          throw refuse('No threat question for that position.', 404);
        const { kind } = position.data;
        const board =
          kind === 'allows'
            ? afterMove(fen, played)
            : kind === 'vision'
              ? fen
              : passedFen(fen);
        const none = body.answer === 'none';
        if (!board || (!none && !tryUci(new Chess(board), body.answer)))
          throw refuse('That move can’t be played there.', 422);
        const threats = threatsOf(board, position.data);
        const correct = threats.length
          ? threats.some(({ uci }) => uci === body.answer)
          : none;
        let rating: Rating | null = null;
        let due: string | null = null;
        if (!practice.answered('threat', position.key)) {
          const quick =
            (body.seconds ?? Number.POSITIVE_INFINITY) <= EASY_SECONDS;
          rating = !correct ? 'again' : quick ? 'easy' : 'good';
          const edits = answerRecords(
            practice,
            'threat',
            position,
            rating,
            {
              answer: body.answer,
              correct,
              points: totalOf(
                pointsFor({
                  kind: 'question',
                  outcome: correct ? 'clean' : 'none',
                }),
              ),
            },
            practice.now,
          );
          await records.change(edits);
          due = String(edits[0].data.due);
          await recordDay(await load());
        }
        return threatAnswerSchema.parse({ correct, threats, rating, due });
      }, signal),
    learnMore: (signal) =>
      edit(async () => {
        const { learnMore: added, today, extraNew } = await load();
        if (added)
          await records.change([
            settingRecord('extra_new_today', {
              day: today,
              count: extraNew + added,
            }),
          ]);
        return { added, day: today };
      }, signal),
    suspendCard: (id, ply, reason) =>
      hide(id, ply, {
        suspended_at: stamp(new Date()),
        suspend_reason: reason,
      }),
    unsuspendCard: (id, ply) => hide(id, ply, {}),
    suspendedCards: (signal) =>
      answer(async () => {
        const { cards } = await load();
        const hidden = await Promise.all(
          [...cards.values()]
            .filter((card) => card.data.suspended_at)
            .map(async ({ game: facts, ply, data }) => {
              const game = await records.game(facts.key);
              const move = game?.moves?.[ply - 1];
              return move
                ? [
                    {
                      game_id: facts.id,
                      ply,
                      suspended_at: String(data.suspended_at),
                      reason: data.suspend_reason ?? null,
                      san: move.san,
                      move_number: move.move_number ?? Math.ceil(ply / 2),
                      color: move.color,
                      pattern: facts.patterns[ply] ?? null,
                      opponent: facts.opponent,
                      played_at: facts.played_at,
                    },
                  ]
                : [];
            }),
        );
        return suspendedCardsSchema.parse(
          hidden
            .flat()
            .sort((a, b) => b.suspended_at.localeCompare(a.suspended_at)),
        );
      }, signal),
    finishReview: (id, body, signal) =>
      edit(async () => {
        const { facts } = await find(id);
        const reviewed_at = stamp(new Date());
        const { marks } = body;
        await records.change([
          {
            kind: 'game_review',
            id: `${facts.key}/${reviewed_at}`,
            data: {
              game: facts.key,
              reviewed_at,
              ...(marks?.length && { marks: JSON.stringify(marks) }),
            },
          },
        ]);
        await recordDay(await load());
        return finishReviewSchema.parse({ reviewed_at });
      }, signal),
    dailyReview: (signal) =>
      edit(async () => {
        const practice = await load();
        const { now, today, counts, watch } = practice;
        const { plan, fresh } = await recordDay(practice);
        const [game] = fresh;
        const { cards, games } = await records.library();
        const analyzed = games.filter((game) => game.analysed).length;
        const time = parsed(
          (await records.all()).get('setting/watch')?.data.value,
        );
        return dailyReviewSchema.parse({
          day: today,
          day_ends_at: dayEnd(now).toISOString(),
          plan,
          streak: streakOf(await days(), today),
          earned: {
            ...pointsTotals(await records.all()),
            sites: puzzleSites(await records.all()),
          },
          lesson: practice.lesson,
          memory: {
            ...counts,
            mastered_today: practice.masteredToday,
            stopped_today: practice.stopped.size,
          },
          learn_more: practice.learnMore,
          tomorrow_due: practice.tomorrow,
          game: game
            ? {
                id: game.id,
                opponent: game.opponent,
                speed: game.speed,
                outcome: game.outcome,
                blunders: game.slips.filter((slip) => slip.kind === 'blunder')
                  .length,
                mistakes: game.slips.filter((slip) => slip.kind === 'mistake')
                  .length,
              }
            : null,
          new_games: fresh.length,
          new_games_slipped: fresh.filter(({ key }) => cards.get(key)?.length)
            .length,
          games: { analyzed, pending: games.length - analyzed },
          focus: practice.focus,
          watch: watchSchema
            .nullable()
            .catch(null)
            .parse(time ?? null),
          extra_kept: watch
            ? watch.kept + (isFinished(practice, watch) ? 1 : 0)
            : 0,
          puzzles: { theme: null, share: null },
        });
      }, signal),
    streakDays: (from, to, signal) =>
      answer(
        async () =>
          streakDaysSchema.parse({
            days: streakDays(await days(), localDay(new Date()), from, to),
          }),
        signal,
      ),
    dayLog: (date, signal) =>
      answer(
        async () =>
          dayLogSchema.parse(
            dayLogOf(
              await records.library(),
              await records.all(),
              date,
              new Date(),
            ),
          ),
        signal,
      ),
  } satisfies Partial<ApiClient>;
}
