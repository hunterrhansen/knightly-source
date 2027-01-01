import type { Deck } from '../../lib/api/practice-contract';
import type { OpeningsToday } from '../openings/opening-progress';
import { dailyGame, replay, studySide } from './master-study';
import { focusNames, type TodayState } from './today-state';

export const MINUTES = { item: 0.5, review: 4, game: 30 };
/** Positions in a day's lesson. */
export const LESSON_ITEMS = 10;
const LESSON_HREF = '/practice?mode=lesson';

type Side = 'white' | 'black';
export type Preview = { fen: string; side: Side };
export type SessionStep = {
  key: 'mistakes' | 'review' | 'openings' | 'game';
  title: string;
  /** Why it is in today's practice, or how it went. */
  detail: string;
  minutes: number;
  done: boolean;
  /** Absent when there is nothing to open yet. */
  action?: { href: string } | 'connect';
  /** An invitation: the day can finish without it. */
  optional?: boolean;
  preview?: Preview;
};
type Return = { when: string; what: string };
export type DailySession = {
  steps: SessionStep[];
  /** The step the main button opens; none once the day is finished. */
  active?: SessionStep;
  started: boolean;
  minutes: number;
  score?: { right: number; total: number };
  returning: Return[];
};
type Results = Pick<Deck, 'results' | 'card'>;

export const plural = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? '' : 's'}`;

/** Your own mistakes first: they are what makes the practice yours. */
function gamesStep(state: TodayState, deck?: Results): SessionStep[] {
  const step = { key: 'mistakes', title: 'Your mistakes' } as const;
  if (state.kind === 'new')
    return [
      {
        ...step,
        detail: 'Connect your games to begin',
        minutes: 0,
        done: false,
        optional: true,
        action: 'connect',
      },
    ];
  if (state.kind === 'processing')
    return [
      {
        ...step,
        detail: state.checked
          ? `${state.checked.done} of ${state.checked.total} games analyzed`
          : 'Analyzing your games',
        minutes: 0,
        done: false,
        optional: true,
      },
    ];
  if (!('review' in state)) return [];
  const { lesson, focus, plan, game } = state.review;
  if (lesson.total) {
    const left = Math.max(0, lesson.total - lesson.done);
    const card = deck?.card;
    return [
      {
        ...step,
        detail: left
          ? `${left}${lesson.done ? ' left' : ' today'}, ${
              focus ? `mostly ${focusNames[focus.key]}` : 'from your games'
            }`
          : `${lesson.done} of ${lesson.total} answered`,
        minutes: left * MINUTES.item,
        done: !left,
        action: { href: LESSON_HREF },
        preview: card ? { fen: card.fen_before, side: card.color } : undefined,
      },
    ];
  }
  // A day without positions: a new game to review takes their place.
  const review = plan.find((item) => item.kind === 'game');
  if (!review) return [];
  return [
    {
      key: 'review',
      title: 'Your latest game',
      detail: review.done
        ? 'Reviewed'
        : game?.opponent
          ? `Against ${game.opponent}`
          : 'Find the moves that mattered',
      minutes: review.done ? 0 : MINUTES.review,
      done: review.done,
      action: { href: game ? `/review/${game.id}` : '/games' },
    },
  ];
}

function openingsStep(openings: OpeningsToday): SessionStep {
  const step = { key: 'openings', title: 'Openings' } as const;
  const { started, answered, left, next } = openings;
  if (!started)
    return {
      ...step,
      detail: 'Choose one to learn',
      minutes: 0,
      done: false,
      optional: true,
      action: { href: '/openings' },
    };
  return {
    ...step,
    detail: next
      ? `${next.title}, ${plural(left, 'move')}`
      : answered
        ? `${plural(answered, 'move')} answered`
        : 'Nothing due today',
    minutes: left * MINUTES.item,
    done: !left,
    action: { href: left ? '/openings?today=1' : '/openings' },
    preview: next && {
      fen: next.fen,
      side: next.side === 'w' ? 'white' : 'black',
    },
  };
}

function gameStep(now: Date, ply: number): SessionStep {
  const game = dailyGame(now);
  const { moves, start, points } = replay(game);
  const done = ply >= moves.length;
  // Where the lesson stands, or the first position it will ask about.
  const at = ply || (points[0] ?? 0);
  return {
    key: 'game',
    title: 'Master game',
    detail: `${game.white}–${game.black}, ${game.opening}`,
    minutes: done ? 0 : Math.max(1, MINUTES.game * (1 - ply / moves.length)),
    done,
    action: { href: '/master-study' },
    preview: {
      fen: moves[at - 1]?.after ?? start,
      side: studySide(game) === 'w' ? 'white' : 'black',
    },
  };
}

/** A `YYYY-MM-DD` day as the learner would say it. */
function whenIs(day: string, now: Date) {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  const ahead = Math.round(
    (Date.UTC(y, m - 1, d) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      86_400_000,
  );
  const date = new Date(y, m - 1, d);
  return ahead === 1
    ? 'Tomorrow'
    : ahead < 7
      ? date.toLocaleDateString(undefined, { weekday: 'long' })
      : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** When what was answered today comes back, soonest first. */
function comingBack(
  openings: OpeningsToday,
  deck: Results | undefined,
  now: Date,
  limit = 5,
): Return[] {
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
  const missed = new Map<string, number>();
  const found = new Map<string, number>();
  for (const { due, correct } of deck?.results ?? [])
    if (due && due > today) {
      const days = correct ? found : missed;
      days.set(due, (days.get(due) ?? 0) + 1);
    }
  const rows = [
    ...[...missed].map(([due, n]) => ({
      due,
      what: `${plural(n, 'position')} you missed`,
    })),
    ...[...found].map(([due, n]) => ({
      due,
      what: `${plural(n, 'position')} you found`,
    })),
    ...openings.returning.map(({ due, title, count }) => ({
      due,
      what: `${plural(count, 'move')}, ${title}`,
    })),
  ].sort((a, b) => a.due.localeCompare(b.due));
  return rows
    .slice(0, limit)
    .map(({ due, what }) => ({ when: whenIs(due, now), what }));
}

/** The day's practice as one list: your mistakes, your openings, then a full
 * game, with what is due first so a short day still covers it. */
export function dailySession({
  state,
  openings,
  gamePly,
  deck,
  now,
}: {
  state: TodayState;
  openings: OpeningsToday;
  /** Moves of the day's master game already followed. */
  gamePly: number;
  deck?: Results;
  now: Date;
}): DailySession {
  const steps = [
    ...gamesStep(state, deck),
    openingsStep(openings),
    gameStep(now, gamePly),
  ];
  const results = deck?.results ?? [];
  return {
    steps,
    active: steps.find((step) => !step.done && !step.optional),
    started:
      gamePly > 0 ||
      openings.answered > 0 ||
      ('review' in state && state.review.lesson.done > 0) ||
      steps.some((step) => step.key === 'review' && step.done),
    minutes: Math.ceil(steps.reduce((sum, step) => sum + step.minutes, 0)),
    score: results.length
      ? {
          right: results.filter((result) => result.correct).length,
          total: results.length,
        }
      : undefined,
    returning: comingBack(openings, deck, now),
  };
}
