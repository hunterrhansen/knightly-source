import type { DayLog } from '../../lib/api/today-contract';
import type { OpeningsOn } from '../openings/opening-progress';
import { LESSON_ITEMS, MINUTES, plural } from './daily-session';
import { dailyGame, replay } from './master-study';

export type DayRow = {
  key: 'mistakes' | 'openings' | 'game' | 'played';
  title: string;
  detail: string;
  /** Finished that day. */
  done?: boolean;
  side?: string;
};
/** What one day other than today held, or holds so far. */
export type DayDetail = {
  log: DayLog;
  /** Opening moves answered on this device that day, or due on one to come. */
  openings: OpeningsOn;
  /** Moves of the day's master game followed. */
  gamePly: number;
};

const civil = (day: string) => {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const minutes = (items: number) =>
  items ? `${Math.ceil(items * MINUTES.item)} min` : undefined;
const named = ({ moves, titles }: OpeningsOn) =>
  titles.length === 1
    ? `${titles[0]}, ${plural(moves, 'move')}`
    : `${plural(moves, 'move')} in ${titles.length} openings`;

/** The day as a page calls it. */
export function dayTitle(date: string, today: string) {
  const ahead = Math.round(
    (civil(date).getTime() - civil(today).getTime()) / 86_400_000,
  );
  return ahead === 0
    ? 'Today'
    : ahead === 1
      ? 'Tomorrow'
      : ahead === -1
        ? 'Yesterday'
        : civil(date).toLocaleDateString(undefined, { weekday: 'long' });
}
export const dayHeading = (date: string) =>
  civil(date).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

function pastRows({ log, openings, gamePly }: DayDetail): DayRow[] {
  const game = dailyGame(civil(log.date));
  const whole = gamePly >= replay(game).moves.length;
  return [
    ...(log.answered
      ? [
          {
            key: 'mistakes' as const,
            title: 'Your mistakes',
            detail: `${log.right} of ${log.answered} right`,
            done: log.answered >= LESSON_ITEMS || log.state === 'done',
          },
        ]
      : []),
    ...(openings.moves
      ? [
          {
            key: 'openings' as const,
            title: 'Openings',
            detail: named(openings),
            done: true,
          },
        ]
      : []),
    ...(gamePly
      ? [
          {
            key: 'game' as const,
            title: 'Master game',
            detail: `${game.white}–${game.black}, ${game.opening}`,
            done: whole,
            side: whole ? undefined : 'Started',
          },
        ]
      : []),
    {
      key: 'played',
      title: 'Your games',
      detail: log.games
        ? `${plural(log.games, 'game')}, ${log.won} won`
        : 'None played',
    },
  ];
}

function comingRows({ log, openings }: DayDetail): DayRow[] {
  const game = dailyGame(civil(log.date));
  return [
    {
      key: 'mistakes',
      title: 'Your mistakes',
      detail: log.due
        ? `${plural(log.due, 'position')} due for review`
        : 'Nothing due yet',
      // The lesson never asks more than this in a day.
      side: minutes(Math.min(log.due, LESSON_ITEMS)),
    },
    {
      key: 'openings',
      title: 'Openings',
      detail: openings.moves ? named(openings) : 'Nothing due yet',
      side: minutes(openings.moves),
    },
    {
      key: 'game',
      title: 'Master game',
      detail: `${game.white}–${game.black}, ${game.opening}`,
      side: `${MINUTES.game} min`,
    },
  ];
}

/** One line on the day, and what it held. */
export function daySummary(
  detail: DayDetail,
  today: string,
): { line: string; rows: DayRow[] } {
  const { log } = detail;
  if (log.date > today)
    return {
      line: 'Planned so far. New mistakes from your games are added that morning.',
      rows: comingRows(detail),
    };
  const rows = pastRows(detail);
  const practiced = rows.length > 1;
  const line =
    log.state === 'done'
      ? log.night
        ? `Night ${log.night} of your streak`
        : 'Part of your streak'
      : log.state === 'frozen'
        ? `${practiced ? 'Lesson not finished.' : 'No practice.'} A freeze kept your streak.`
        : log.state === 'missed'
          ? practiced
            ? 'Lesson not finished, so this day didn’t count toward a streak.'
            : 'No practice this day.'
          : log.state === 'rest'
            ? 'Nothing was due, so your streak was safe.'
            : practiced
              ? 'Before your first streak.'
              : 'No practice yet.';
  return { line, rows };
}
