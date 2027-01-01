import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  type Opening,
  type OpeningStep,
  openings,
  openingsOn,
  openingsToday,
  ready,
} from './opening-library';
import {
  answerOpening,
  loadOpeningProgress,
  useOpeningProgress,
} from './opening-progress';

const day = (date: number, hour = 12) => new Date(2027, 0, date, hour);
const quick = { hinted: false, seconds: 3 };
const opening = (id: string) =>
  openings().find((item) => item.id === id) as Opening;
/** Every position to remember in an opening, once each. */
function positions({ lines }: Opening) {
  const steps = new Map<string, OpeningStep & { card: string }>();
  for (const line of lines)
    for (const step of line.steps)
      if (step.card && !steps.has(step.card))
        steps.set(step.card, { ...step, card: step.card });
  return [...steps.values()];
}
async function progress() {
  const { result, unmount } = renderHook(() => useOpeningProgress());
  await act(loadOpeningProgress);
  await waitFor(() => expect(result.current.schedule).toBeDefined());
  const { schedule } = result.current;
  unmount();
  return schedule ?? new Map();
}

test('only the first answer of the day to a new or due move changes its schedule', async () => {
  const [step] = positions(opening('petrov-black'));
  if (!step) throw new Error('no position');
  const wrong = await answerOpening(step, { uci: 'a7a6', ...quick }, day(4));
  expect(wrong).toEqual({ correct: false, due: '2027-01-05' });
  // Trying again the same day is feedback, not a better grade.
  const retry = await answerOpening(step, { uci: step.uci, ...quick }, day(4));
  expect(retry).toEqual({ correct: true, due: '2027-01-05' });
  const next = await answerOpening(step, { uci: step.uci, ...quick }, day(5));
  expect(next.due && next.due > '2027-01-05').toBe(true);
  // Practising ahead of the review date leaves it where it was.
  const [, other] = positions(opening('petrov-black'));
  if (!other) throw new Error('no position');
  const easy = await answerOpening(other, { uci: other.uci, ...quick }, day(4));
  const early = await answerOpening(other, { uci: 'a7a6', ...quick }, day(5));
  expect(early).toEqual({ correct: false, due: easy.due });
});

test('a hint counts as forgetting', async () => {
  const [step] = positions(opening('petrov-black'));
  if (!step) throw new Error('no position');
  const answer = { uci: step.uci, hinted: true, seconds: 3 };
  expect(await answerOpening(step, answer, day(4))).toEqual({
    correct: true,
    due: '2027-01-05',
  });
});

test('all openings share ten new moves a day, and due reviews are never held back', async () => {
  const today = '2027-01-04';
  const petrov = positions(opening('petrov-black'));
  expect(openingsToday(await progress(), today)).toMatchObject({
    started: false,
    left: 0,
  });
  for (const step of petrov.slice(0, 9))
    await answerOpening(step, { uci: 'a7a6', ...quick }, day(4));
  const london = opening('london-white');
  expect(ready(london, await progress(), today).fresh).toHaveLength(1);
  const now = openingsToday(await progress(), today);
  expect(now).toMatchObject({ answered: 9, left: 1 });
  // Another opening's moves wait until the learner starts it.
  expect(now.next?.id).toBe('petrov-black');
  expect(now.returning).toEqual([
    { due: '2027-01-05', title: 'Petrov Defense', count: 9 },
  ]);
  const titles = ['Petrov Defense'];
  expect(openingsOn(await progress(), today, 'answered')).toEqual({
    moves: 9,
    titles,
  });
  expect(openingsOn(await progress(), '2027-01-05', 'due')).toEqual({
    moves: 9,
    titles,
  });
  // Tomorrow the nine missed moves are due beside ten new ones.
  expect(openingsToday(await progress(), '2027-01-05').left).toBe(19);
});

test('an unreadable entry does not block the rest', async () => {
  const [first, second] = positions(opening('petrov-black'));
  if (!first || !second) throw new Error('no position');
  await answerOpening(first, { uci: first.uci, ...quick }, day(4));
  await AsyncStorage.setItem(`knightly.openings.v1/${second.card}`, '{');
  expect([...(await progress()).keys()]).toEqual([first.card]);
});
