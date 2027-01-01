import type { SavedRecord } from './api/record-sync';
import { type Lesson, posts } from './curriculum';
import { easierBy, type PuzzleChoice } from './puzzle-settings';
import {
  type Puzzle,
  type PuzzleLibrary,
  pickPuzzle,
  playedIn,
  servedPuzzle,
} from './puzzles';
import { addDays, localDay, stamp } from './saved-days';
import { type Library, nameless } from './saved-games';
import { courseOf } from './saved-journey';
import {
  memoryOf,
  type Practice,
  type PracticePosition,
  puzzlesOf,
  settingOf,
  settingRecord,
  weaknesses,
} from './saved-practice';
import { puzzleTries } from './saved-progress';

/** Which puzzles a lesson asks, and how each post is introduced and tested.
 * The rules are the retained backend's (puzzles.py, wards.py, extra.py,
 * intros.py, challenge.py). */

type Records = ReadonlyMap<string, SavedRecord>;
type Test = { ward: string; day: string; started_at: string };

const RECENT_DAYS = 90;
const RATED_GAMES = 40;
const FIRST_RATING = 1200;
const LOWEST_TARGET = 500;
/** Your level moves fast until this many answers have placed it. */
const PROVISIONAL = 20;
const PROVISIONAL_STEP = 80;
const STEP = 24;
const THEME_STEP = 32;
const UNKNOWN = 250;
/** Days until a passed lesson comes back, by its right answers in a row. */
const REVIEW_DAYS = [2, 4, 8, 16, 32, 64, 128];
/** A puzzle this close to the wanted rating still feels like your level. */
const NEAR = 450;
const TEST_PAGE = 12;
const TEST_RIGHT = 10;
const SUGGEST_ABOVE = 150;
/** The most moves of yours a lesson's puzzles ask for, by its step. */
const depths: Record<string, number> = { 1: 1, 2: 2, 3: 3, 4: 3, 5: 3, 6: 4 };
/** Endings played out to the end, at whatever length they take. */
const technique =
  'keySquares opposition squareOfPawn rookPawn queenMate rookMate queenVsPawn rookVsPawn wrongBishop rookEndingWin rookEndingDraw stalemate drawBasics drawPieces'.split(
    ' ',
  );
/** Lessons that want an ending with at most one piece besides the pawns. */
const simpleEndings = [
  'pawn-endings',
  'seventh-rank-4',
  'bishop-against-pawns',
];
/** How far from your level a defending puzzle from the same part of the game
 * may be, before one from another part is better. */
const DEFENCE_SPREAD = 450;
/** What practice falls back to when the post has nothing left to ask. */
const tactics =
  'hangingPiece fork pin skewer discoveredAttack backRankMate mate promotion enPassant advancedPawn trappedPiece smotheredMate'.split(
    ' ',
  );
const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** Intros whose positions were chosen by hand. */
const chosen: Record<string, [fen: string, moves: string][]> = {
  activity: [['7k/8/8/8/8/8/8/N6K w - - 0 1', 'h1g1 h8g8 a1b3 g8h8 b3d4']],
  'golden-rules': [[start, 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1']],
  'opening-principles': [
    [start, 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7'],
    [
      'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
      'g8f6 h5f7',
    ],
  ],
  stalemate: [
    ['6k1/8/5K2/6Q1/8/8/8/8 b - - 0 1', 'g8h8 g5g6'],
    ['6k1/8/5K2/6Q1/8/8/8/8 b - - 0 1', 'g8h8 g5g7'],
  ],
};

/** A lesson taught from your own games practices on loose pieces too. */
const practiced = ({ themes }: Lesson) =>
  themes.length ? themes : ['hangingPiece'];
const isShort = ({ step }: Lesson, theme: string, { moves }: Puzzle) =>
  technique.includes(theme) ||
  moves.length <= 2 * (depths[step.slice(0, 1)] ?? 4);
const hasShape = ({ key }: Lesson, { fen }: Puzzle) =>
  !simpleEndings.includes(key) ||
  (fen.split(' ')[0]?.match(/[qrbn]/gi) ?? []).length <= 1;
const expected = (puzzle: number, you: number) =>
  1 / (1 + 10 ** ((puzzle - you) / 400));

/** The puzzle level your first tries show, starting from your game rating. */
export function levelOf(library: Library, records: Records) {
  const ratings = library.games
    .filter((game) => game.rated && game.stats.rating !== null)
    .slice(0, RATED_GAMES)
    .map((game) => game.stats.rating ?? 0);
  let level = ratings.length
    ? Math.round(ratings.reduce((sum, r) => sum + r, 0) / ratings.length)
    : FIRST_RATING;
  const rated = puzzleTries(records).filter(({ rating }) => rating);
  for (const [n, { rating, correct }] of rated.entries())
    level +=
      (n < PROVISIONAL ? PROVISIONAL_STEP : STEP) *
      (Number(correct) - expected(rating, level));
  return Math.round(level);
}
/** Whether to offer a test: your level is well above the post's puzzles. */
export function suggestsTest(
  library: Library,
  records: Records,
  { difficulty }: PuzzleLibrary,
  post: string,
) {
  const usual = difficulty[post];
  return !!usual && levelOf(library, records) >= usual + SUGGEST_ABOVE;
}

/** A lesson's intro: a position played out, then one to try. */
export function introOf({ puzzles }: PuzzleLibrary, lesson: Lesson) {
  const own = chosen[lesson.key]?.map(([fen, moves]) =>
    playedIn(fen, moves.split(' ')),
  );
  const easiest = () =>
    practiced(lesson)
      .flatMap((theme) =>
        puzzles
          .filter(
            (puzzle) =>
              puzzle.themes.includes(theme) &&
              isShort(lesson, theme, puzzle) &&
              hasShape(lesson, puzzle),
          )
          .sort((a, b) => a.rating - b.rating)
          .slice(0, 2),
      )
      .slice(0, 2)
      .map(({ id, fen, moves }) => ({ id, ...playedIn(fen, moves) }));
  const [example = null, guided = null] = own ?? easiest();
  return { lesson: lesson.key, name: lesson.name, example, guided };
}

export type Lessons = ReturnType<typeof lessonsAt>;
/** What the course asks at one moment. */
export function lessonsAt(
  library: Library,
  records: Records,
  practice: Practice,
  bundled: PuzzleLibrary,
) {
  const { today, cards, answers } = practice;
  const { puzzles, difficulty } = bundled;
  const { wards, reached, saves } = courseOf(library, records, practice);
  const index = wards.findIndex(({ state }) => state === 'current');
  const ward = wards[index];
  const lessons = posts[index]?.lessons ?? [];
  const tries = puzzleTries(records);
  const tried = new Set(tries.flatMap(({ own, id }) => (own ? [id] : [])));
  const level = levelOf(library, records);
  const target = Math.max(
    LOWEST_TARGET,
    level - easierBy[puzzlesOf(records).difficulty],
  );
  const recent = `${addDays(today, -RECENT_DAYS)}T00:00:00Z`;
  const lately = tries.filter(({ at }) => at >= recent);
  const isNew = ({ id }: Puzzle) => !tried.has(id);

  /** The lesson's next puzzle, as short as its step asks when there is one. */
  function onLesson(lesson: Lesson, seed: string, near = target) {
    for (const theme of practiced(lesson)) {
      const fits = (puzzle: Puzzle) =>
        isNew(puzzle) && (!lesson.themes.length || hasShape(lesson, puzzle));
      const pick = (also: (puzzle: Puzzle) => boolean) =>
        pickPuzzle(puzzles, theme, near, `${seed}:${theme}`, also);
      const puzzle =
        pick((other) => fits(other) && isShort(lesson, theme, other)) ??
        pick(fits);
      if (puzzle) return puzzle;
    }
    return;
  }

  /** How much a lesson is worth asking: how far you are below its puzzles,
   * and how little is known about that. */
  function worth(lesson: Lesson) {
    let theme = level;
    let count = 0;
    for (const { themes, rating, correct } of lately)
      if (rating && themes.some((name) => lesson.themes.includes(name))) {
        theme += THEME_STEP * (Number(correct) - expected(rating, theme));
        count++;
      }
    const usual = difficulty[ward?.key ?? ''] ?? 0;
    return (
      Math.max(0, usual - theme) +
      UNKNOWN * Math.max(60 / 350, 1 / Math.sqrt(1 + count))
    );
  }
  const isHeld = ({ key }: Lesson) =>
    !!ward?.lessons.find((lesson) => lesson.key === key)?.held;
  const inOrder = [...lessons].sort(
    (a, b) => Number(isHeld(a)) - Number(isHeld(b)) || worth(b) - worth(a),
  );

  /** The post's idea, or your weakest tactic once it has nothing to ask. */
  function idea() {
    for (const lesson of inOrder) {
      const puzzle = onLesson(lesson, today);
      if (puzzle)
        return { puzzle: servedPuzzle(puzzle), mode: 'taught' as const };
    }
    const weak = [...weaknesses(library.games, today)]
      .sort(([, a], [, b]) => a - b)
      .slice(0, 1)
      .map(([tactic]) => tactic);
    for (const tactic of [...weak, ...tactics]) {
      const puzzle = pickPuzzle(puzzles, tactic, target, today, isNew);
      if (puzzle)
        return { puzzle: servedPuzzle(puzzle), mode: 'volume' as const };
    }
    return;
  }

  /** An idea from a post already passed, the most overdue first. */
  function earlier() {
    const due = posts.slice(0, index).flatMap((post) => {
      const cleared = reached[post.key]?.cleared ?? today;
      return post.lessons.map((lesson) => {
        const names = practiced(lesson);
        let last = cleared;
        let streak = 0;
        for (const { at, themes, correct } of lately) {
          const day = localDay(new Date(at));
          if (day < cleared || !themes.some((name) => names.includes(name)))
            continue;
          if (day > last) last = day;
          streak = correct ? streak + 1 : 0;
        }
        const wait = REVIEW_DAYS[Math.min(streak, REVIEW_DAYS.length - 1)] ?? 2;
        return { lesson, due: addDays(last, wait) };
      });
    });
    due.sort(
      (a, b) =>
        a.due.localeCompare(b.due) || a.lesson.key.localeCompare(b.lesson.key),
    );
    for (const { lesson } of due) {
      const puzzle = onLesson(lesson, today);
      if (puzzle)
        return { puzzle: servedPuzzle(puzzle), mode: 'review' as const };
    }
    return;
  }

  /** A puzzle like a position of yours: with the tactic you missed, or on
   * defending when you allowed one. */
  function family(card: PracticePosition) {
    const { game, ply, key } = card;
    const tactic = game.patterns[ply];
    if (!tactic || nameless.includes(tactic)) return;
    const phase = game.phases[ply];
    const seed = `${today}:${key}`;
    const inPhase = ({ themes }: Puzzle) => !!phase && themes.includes(phase);
    const defence =
      game.sides[ply] === 'allowed'
        ? (pickPuzzle(
            puzzles,
            'defensiveMove',
            target,
            seed,
            (other) =>
              isNew(other) &&
              inPhase(other) &&
              Math.abs(other.rating - target) <= DEFENCE_SPREAD,
          ) ?? pickPuzzle(puzzles, 'defensiveMove', target, seed, isNew))
        : undefined;
    const puzzle =
      defence ??
      pickPuzzle(
        puzzles,
        tactic,
        target,
        seed,
        (other) => isNew(other) && inPhase(other),
      ) ??
      pickPuzzle(puzzles, tactic, target, seed, isNew);
    return puzzle && { card, puzzle, defends: puzzle === defence };
  }
  const triedToday = (key: string) =>
    tries.some(
      ({ family, at }) => family === key && localDay(new Date(at)) === today,
    );
  /** The newest position first met today that has had no such puzzle yet. */
  function familyDue() {
    const before = new Set(
      answers.filter(({ day }) => day < today).map(({ key }) => key),
    );
    const had = new Set(tries.map((attempt) => attempt.family));
    for (const { key, day } of [...answers].reverse()) {
      const card = cards.get(key);
      if (day !== today || !card || before.has(key) || had.has(key)) continue;
      const found = family(card);
      if (found) return found;
    }
    return;
  }
  /** In an extra lesson: a move you hold that still needs one solved. */
  function familyHeld() {
    const right = new Map(answers.map(({ key, data }) => [key, data.correct]));
    const held = [...cards.values()]
      .filter(
        ({ key, data }) =>
          !data.suspended_at &&
          right.get(key) &&
          !practice.families.has(key) &&
          !triedToday(key),
      )
      .sort(
        (a, b) =>
          (memoryOf(b.data)?.stability ?? 0) -
          (memoryOf(a.data)?.stability ?? 0),
      );
    for (const card of held) {
      const found = family(card);
      if (found) return found;
    }
    return;
  }

  /** The next puzzle on a chosen theme or opening, and whether it is near
   * your level. */
  function onTheme({ value, openings }: PuzzleChoice) {
    const puzzle = openings
      ? pickPuzzle(
          puzzles,
          undefined,
          target,
          today,
          (other) =>
            isNew(other) &&
            other.openings.some((opening) => openings.includes(opening)),
        )
      : pickPuzzle(puzzles, value, target, today, isNew);
    return (
      puzzle && {
        puzzle: servedPuzzle(puzzle),
        near: Math.abs(puzzle.rating - target) <= NEAR,
      }
    );
  }

  const seen = (settingOf(records, 'lesson_intros') ?? {}) as Record<
    string,
    string
  >;
  const open = settingOf(records, 'post_challenge') as Test | null | undefined;
  const test = open?.ward === ward?.key ? open : undefined;

  /** The open test's answers so far, and its next position or its result. */
  function testNow() {
    if (!test || !ward) return;
    const names = new Set(lessons.flatMap(practiced));
    const results = tries
      .filter(
        ({ own, at, themes }) =>
          own &&
          at >= test.started_at &&
          themes.some((theme) => names.has(theme)),
      )
      .slice(0, TEST_PAGE);
    const done = results.length;
    const right = results.filter(({ correct }) => correct).length;
    const progress = { done, right, total: TEST_PAGE, ward: ward.key };
    if (done < TEST_PAGE) {
      const near = difficulty[ward.key] ?? target;
      const seed = `${test.started_at}:${done}`;
      const puzzle = lessons
        .map((_, i) => lessons[(done + i) % lessons.length])
        .flatMap((lesson) => (lesson && onLesson(lesson, seed, near)) ?? [])[0];
      return {
        progress: { ...progress, passed: null },
        puzzle: puzzle ? servedPuzzle(puzzle) : null,
        saves: [],
      };
    }
    const games_not_yet = ward.lessons.some(({ games }) => games === 'not_yet');
    const passed = right >= TEST_RIGHT && !games_not_yet;
    return {
      progress: { ...progress, passed, games_not_yet },
      puzzle: null,
      saves: [
        settingRecord('post_challenge', null),
        ...(passed
          ? [
              settingRecord('wards_reached', {
                ...reached,
                [ward.key]: {
                  entered: today,
                  ...reached[ward.key],
                  cleared: today,
                  tested_out: true,
                },
              }),
            ]
          : []),
      ],
    };
  }

  return {
    ward,
    saves,
    /** Whether the post is taught by taking loose pieces in your own games. */
    fromGames: lessons.some(({ themes }) => !themes.length),
    idea,
    earlier,
    onTheme,
    familyDue,
    familyHeld,
    /** The post's first lesson not introduced yet. */
    intro: () => {
      const lesson = lessons.find(({ key }) => !seen[key]);
      return lesson && introOf(bundled, lesson);
    },
    introduced: (key: string) =>
      seen[key]
        ? []
        : [settingRecord('lesson_intros', { ...seen, [key]: today })],
    testNow,
    /** Opens the post's test, unless it is open already. */
    openTest: () =>
      test || !ward
        ? []
        : [
            settingRecord('post_challenge', {
              ward: ward.key,
              day: today,
              started_at: stamp(practice.now),
            }),
          ],
  };
}
