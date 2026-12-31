import type { SavedRecord } from './api/record-sync';
import type { DailyReview } from './api/today-contract';

/** Calendar days on this device, and the streak counted over the account's
 * saved days. The rules are the retained backend's (daily.py). */

type StreakDay = DailyReview['streak']['week'][number];
type Flags = { game?: boolean; goal?: boolean; planned?: number };
export type SavedDays = Map<string, Flags>;

/** A kept week earns one freeze, spent by itself on a missed day. */
const FREEZE_EVERY = 7;
const MAX_FREEZES = 2;

const two = (value: number) => `${value}`.padStart(2, '0');
/** The learner's calendar day at `at`. */
export const localDay = (at: Date) =>
  `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
export function addDays(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
/** When the learner's calendar day ends. */
export const dayEnd = (at: Date) =>
  new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1);
/** A time as records write it. */
export const stamp = (at: Date) => at.toISOString().replace(/\.\d+/, '');

export function savedDays(records: Iterable<SavedRecord>): SavedDays {
  const days: SavedDays = new Map();
  for (const { kind, id, data } of records)
    if (kind === 'day') days.set(id, data);
  return days;
}

/** Every day's state from the first one that counts, in one oldest-first pass. */
function replay(days: SavedDays, today: string) {
  const states = new Map<string, StreakDay>();
  const set = (
    date: string,
    state: StreakDay['state'],
    night: number | null = null,
  ) => states.set(date, { date, state, night });
  const past = [...days].filter(([day]) => day <= today).sort();
  const kept = past.filter(([, day]) => day.goal || day.game).map(([d]) => d);
  for (const [day, { goal, game, planned }] of past)
    if (!goal && !game && planned === 0) set(day, 'rest');
  let count = 0;
  let best = 0;
  let freezes = 0;
  for (let day = kept[0] ?? today; day < today; day = addDays(day, 1)) {
    if (kept.includes(day)) {
      set(day, 'done', ++count);
      best = Math.max(best, count);
      if (count % FREEZE_EVERY === 0)
        freezes = Math.min(MAX_FREEZES, freezes + 1);
    } else if (states.has(day)) {
      // Nothing was planned: a day of rest neither breaks nor extends it.
    } else if (count && freezes) {
      freezes--;
      set(day, 'frozen');
    } else {
      set(day, 'missed');
      count = 0;
    }
  }
  const safe = kept.includes(today);
  if (safe) best = Math.max(best, ++count);
  set(today, safe ? 'done' : 'today', safe ? count : null);
  return { states, count, best, freezes, safe, kept };
}

/** Each day's streak state from `from` to `to`. */
export function streakDays(
  days: SavedDays,
  today: string,
  from: string,
  to: string,
): StreakDay[] {
  const { states } = replay(days, today);
  const out: StreakDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1))
    out.push(
      states.get(date) ?? {
        date,
        state: date > today ? 'upcoming' : 'none',
        night: null,
      },
    );
  return out;
}

export function streakOf(
  days: SavedDays,
  today: string,
): DailyReview['streak'] {
  const { count, best, freezes, safe, kept } = replay(days, today);
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(today, -weekday);
  return {
    count,
    best,
    freezes,
    safe_today: safe,
    last_kept: kept.at(-1) ?? null,
    nights_total: kept.length,
    week: streakDays(days, today, monday, addDays(monday, 6)),
  };
}
