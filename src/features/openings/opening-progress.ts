import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { z } from 'zod';
import { schedule } from '../../lib/fsrs';
import {
  type OpeningStep,
  openingsOn,
  openingsToday,
  type Schedule,
} from './opening-library';

export type { OpeningsOn, OpeningsToday } from './opening-library';

/** A remembered answer this quick, without a hint, spaces out faster. */
const EASY_SECONDS = 10;
const PREFIX = 'knightly.openings.v1/';
const rating = z.enum(['again', 'hard', 'good', 'easy']);
/** One position's history. Each has its own entry on the device, so an answer
 * never rewrites another position's. */
const savedSchema = z.object({
  due: z.string(),
  memory: z.object({
    stability: z.number(),
    difficulty: z.number(),
    reviewedAt: z.string(),
  }),
  reviews: z
    .array(
      z.object({
        day: z.string(),
        at: z.string(),
        uci: z.string(),
        rating,
        due: z.string(),
      }),
    )
    .min(1),
});
type Saved = z.infer<typeof savedSchema>;
type Answer = { uci: string; hinted: boolean; seconds: number };
export type OpeningAnswer = {
  correct: boolean;
  /** The next review, or none while the position is not being scheduled. */
  due?: string;
};

export function localDay(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function parse(stored: string | null): Saved | undefined {
  try {
    return stored ? savedSchema.parse(JSON.parse(stored)) : undefined;
  } catch {
    // An unreadable entry starts again instead of blocking every opening.
    return undefined;
  }
}
const summary = ({ due, reviews }: Saved) => ({
  due,
  firstDay: reviews[0]?.day ?? due,
  lastDay: reviews.at(-1)?.day ?? due,
  days: reviews.map(({ day }) => day),
});

type State = { schedule?: Schedule; error?: string };
let state: State = {};
const listeners = new Set<() => void>();
function publish(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

// One at a time, so reading everything never publishes over a newer answer.
let last: Promise<unknown> = Promise.resolve();
function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const run = last.then(work);
  last = run.catch(() => {});
  return run;
}

export const loadOpeningProgress = () => enqueue(load);
async function load() {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
      key.startsWith(PREFIX),
    );
    const loaded = new Map<string, ReturnType<typeof summary>>();
    for (const [key, stored] of await AsyncStorage.multiGet(keys)) {
      const saved = parse(stored);
      if (saved) loaded.set(key.slice(PREFIX.length), summary(saved));
    }
    publish({ schedule: loaded });
  } catch {
    publish({
      ...state,
      error: 'Saved progress on this device could not be read.',
    });
  }
}

/** Grades an answer. Only the first one a day to a new or due position changes
 * its schedule; retries and practice ahead are feedback alone. */
export const answerOpening = (
  step: OpeningStep & { card: string },
  answer: Answer,
  now = new Date(),
) => enqueue(() => save(step, answer, now));
async function save(
  step: OpeningStep & { card: string },
  answer: Answer,
  now: Date,
): Promise<OpeningAnswer> {
  const key = PREFIX + step.card;
  const correct = answer.uci === step.uci;
  const today = localDay(now);
  const saved = parse(await AsyncStorage.getItem(key));
  if (saved && (saved.due > today || saved.reviews.at(-1)?.day === today))
    return { correct, due: saved.due };
  const grade =
    !correct || answer.hinted
      ? 'again'
      : answer.seconds <= EASY_SECONDS
        ? 'easy'
        : 'good';
  const { memory, days } = schedule(saved?.memory, grade, now);
  const due = localDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days),
  );
  const next: Saved = {
    due,
    memory,
    reviews: [
      ...(saved?.reviews ?? []),
      {
        day: today,
        at: now.toISOString(),
        uci: answer.uci,
        rating: grade,
        due,
      },
    ],
  };
  await AsyncStorage.setItem(key, JSON.stringify(next));
  publish({
    schedule: new Map(state.schedule).set(step.card, summary(next)),
  });
  return { correct, due };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** This device's opening schedule, kept current while a screen shows it. */
export function useOpeningProgress() {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
  useEffect(() => {
    void loadOpeningProgress();
    // Coming back may be a new day, or follow answers in another tab.
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void loadOpeningProgress();
    });
    return () => subscription.remove();
  }, []);
  return current;
}

/** Today's opening practice, once this device's progress is read. */
export function useOpeningsToday() {
  const { schedule: saved } = useOpeningProgress();
  const today = localDay(new Date());
  return useMemo(() => saved && openingsToday(saved, today), [saved, today]);
}

/** One day's opening practice: answered, or due when it is still to come. */
export function useOpeningsOn(date: string, which: 'answered' | 'due') {
  const { schedule: saved } = useOpeningProgress();
  return useMemo(
    () => saved && openingsOn(saved, date, which),
    [saved, date, which],
  );
}
