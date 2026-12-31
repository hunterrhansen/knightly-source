import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { BoardProps } from '../../chess/board';
import { openings } from './opening-library';
import { answerOpening } from './opening-progress';
import { OpeningsScreen } from './openings-screen';

let mockParams = {};
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useRouter: () => ({ canGoBack: () => true }),
  Stack: { Screen: () => null },
}));
jest.mock('../../chess/board', () => ({
  Chessboard: (props: BoardProps) => {
    const { View } = require('react-native');
    return <View testID="opening-board" {...props} />;
  },
}));

const board = () => screen.getByTestId('opening-board').props as BoardProps;
const press = (name: string) =>
  fireEvent.press(screen.getByRole('button', { name }));
const move = (from: string, to: string, positionId = board().position.id) =>
  ({
    from,
    to,
    positionId,
    attemptId: `${from}${to}`,
    source: 'activation',
  }) as Parameters<BoardProps['onAttempt']>[0];
const saved = async () => (await AsyncStorage.getAllKeys()).length;
async function open(name: string) {
  render(<OpeningsScreen />);
  fireEvent.press(await screen.findByRole('button', { name }));
}

test('Learn plays both sides with their notes and saves nothing', async () => {
  await open('Learn Petrov Defense');
  press('Play e4');
  press('Play e5');
  press('Play Nf3');
  expect(
    screen.getByText('Attack e4 instead of defending e5.'),
  ).toBeOnTheScreen();
  expect(board().position.fen).toContain(' b ');
  expect(await saved()).toBe(0);
});

test('practice ignores a move from another position and saves a double move once', async () => {
  await open('Learn Petrov Defense');
  press('Practice');
  await act(async () => board().onAttempt(move('e7', 'e5', 'stale')));
  expect(await saved()).toBe(0);
  const { onAttempt } = board();
  const attempt = move('e7', 'e5');
  await act(async () => {
    onAttempt(attempt);
    onAttempt(attempt);
  });
  expect(await screen.findByText('Correct')).toBeOnTheScreen();
  const [key] = await AsyncStorage.getAllKeys();
  expect(
    JSON.parse((await AsyncStorage.getItem(key ?? '')) ?? '').reviews,
  ).toHaveLength(1);
  press('Continue line');
  // White's Nf3 has been played, so it is Black's move again.
  expect(board().position.fen).toContain('5N2');
  expect(board().policy.mode).toBe('movable');
});

test('a review moves on through the positions left today', async () => {
  await open('Review Petrov Defense');
  const first = board().position.fen;
  await act(async () => board().onAttempt(move('d7', 'd6')));
  expect(
    await screen.findByText(/Your opening plays e5\. Next review/),
  ).toBeOnTheScreen();
  press('Next move');
  expect(board().position.fen).not.toBe(first);
});

test('an answer the device could not save can be saved again', async () => {
  await open('Learn Petrov Defense');
  press('Practice');
  jest
    .mocked(AsyncStorage.setItem)
    .mockImplementationOnce(() => Promise.reject(new Error('full')));
  await act(async () => board().onAttempt(move('e7', 'e5')));
  expect(await screen.findByText('Answer not saved')).toBeOnTheScreen();
  expect(await saved()).toBe(0);
  press('Try saving again');
  expect(await screen.findByText('Correct')).toBeOnTheScreen();
  expect(await saved()).toBe(1);
});

test('today’s practice reviews each started opening in turn, then returns', async () => {
  const { router } = jest.requireMock('expo-router');
  const answer = async (id: string) => {
    const opening = openings().find((item) => item.id === id);
    const step = opening?.lines[0]?.steps.find((item) => item.card);
    if (!step?.card) throw new Error('no position');
    await answerOpening(
      { ...step, card: step.card },
      { uci: '0000', hinted: true, seconds: 1 },
      new Date(Date.now() - 86_400_000),
    );
  };
  await answer('petrov-black');
  await answer('london-white');
  mockParams = { today: '1' };
  render(<OpeningsScreen />);
  const titles = new Set<string>();
  // Two due moves and ten new ones, whichever opening they come from.
  for (let i = 0; i < 12; i++) {
    const title = await screen.findByText(/ · Review$/);
    titles.add(String(title.props.children[0]));
    expect(screen.queryByRole('button', { name: 'Learn' })).toBeNull();
    await act(async () => press('Show solution'));
    press('Next move');
    const next = screen.queryByRole('button', { name: /^Next: / });
    if (next) fireEvent.press(next);
  }
  expect(titles).toEqual(new Set(['Petrov Defense', 'London System']));
  press('Back to today’s practice');
  expect(router.back).toHaveBeenCalledTimes(1);
  mockParams = {};
});
