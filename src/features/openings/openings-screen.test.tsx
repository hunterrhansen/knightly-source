import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type { BoardProps } from '../../chess/board';
import { openings } from './opening-library';
import { answerOpening } from './opening-progress';
import { OpeningsScreen } from './openings-screen';

let mockParams = {};
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useRouter: () => ({ canGoBack: () => true }),
  Stack: {
    Screen: ({ options }: { options: { title: string } }) => {
      const { Text } = require('react-native');
      return <Text testID="title">{options.title}</Text>;
    },
    Toolbar: Object.assign(
      ({ children }: { children: ReactNode }) => children,
      {
        Button: (props: {
          accessibilityLabel: string;
          onPress: () => void;
        }) => {
          const { Pressable } = require('react-native');
          return <Pressable accessibilityRole="button" {...props} />;
        },
      },
    ),
  },
}));
const mockOpenAnalysis = jest.fn();
let mockPhase = 'error';
jest.mock('../../lib/auth/auth-provider', () => ({
  useFoundation: () => ({ phase: mockPhase }),
}));
jest.mock('../../lib/auth/session-boundary', () => ({
  useSessionScope: () => ({ scope: {} }),
}));
jest.mock('../../lib/analysis-start', () => ({
  openAnalysis: (...args: unknown[]) => mockOpenAnalysis(...args),
}));
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
// The board waits for its measured size, which tests do not have.
jest.mock('../../components/ui/fitted-board', () => ({
  FittedBoard: ({ board, below }: { board: BoardProps; below: ReactNode }) => {
    const { Chessboard } = require('../../chess/board');
    return (
      <>
        <Chessboard {...board} />
        {below}
      </>
    );
  },
}));
const mockBoards = { opened: 0 };
jest.mock('../../chess/board', () => ({
  ...jest.requireActual('../../chess/board'),
  Chessboard: (props: BoardProps) => {
    const { View } = require('react-native');
    const { useEffect } = require('react');
    useEffect(() => {
      mockBoards.opened += 1;
    }, []);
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
jest.useFakeTimers();
/** The moment an answer stays on the board before the line goes on. */
const pause = () => act(async () => void jest.advanceTimersByTime(1000));
const play = (from: string, to: string) =>
  act(async () => board().onAttempt(move(from, to)));
const placed = () => board().position.fen.split(' ')[0];
const E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
const E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR';
const E4_E5_NF3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R';
async function open(name: string) {
  render(<OpeningsScreen />);
  fireEvent.press(await screen.findByRole('button', { name }));
}
async function practice() {
  await open('Learn Petrov Defense');
  press('Options');
  fireEvent.press(screen.getByRole('button', { name: /^Choose from/ }));
  press('Practice');
  fireEvent.press(screen.getByRole('button', { name: /^1\. / }));
}

test('Learn shows each of your moves, and the opponent replies to them', async () => {
  await open('Learn Petrov Defense');
  mockBoards.opened = 0;
  // White starts by itself.
  await pause();
  expect(placed()).toBe(E4);
  expect(screen.getByText('Play e5')).toBeOnTheScreen();
  expect(board().presentation.arrows).toMatchObject([{ from: 'e7', to: 'e5' }]);
  await play('e7', 'e5');
  // Your move and its mark first, then the reply and the next move to play.
  expect(placed()).toBe(E4_E5);
  expect(board().presentation.correct?.square).toBe('e5');
  await pause();
  expect(placed()).toBe(E4_E5_NF3);
  expect(
    screen.getByText('Attack e4 instead of defending e5.'),
  ).toBeOnTheScreen();
  expect(board().policy.mode).toBe('movable');
  press('Previous move');
  expect(placed()).toBe(E4);
  // One board throughout, so moving on never flickers.
  expect(mockBoards.opened).toBe(0);
  expect(await saved()).toBe(0);
});

test('a wrong move is marked, taken back and tried again, then shown', async () => {
  await practice();
  for (const to of ['d6', 'd5']) {
    expect(board().presentation.arrows).toEqual([]);
    await play('d7', to);
    expect(board().presentation.highlights).toContainEqual({
      square: to,
      tone: 'error',
    });
    expect(board().policy.mode).toBe('read-only');
    await pause();
    expect(placed()).toBe(E4);
    expect(board().presentation.preview).toBeUndefined();
    expect(board().policy.mode).toBe('movable');
  }
  expect(screen.getByText('Play e5')).toBeOnTheScreen();
  await play('e7', 'e5');
  await pause();
  expect(placed()).toBe(E4_E5_NF3);
});

test('practice ignores a move from another position and saves a double move once', async () => {
  await practice();
  await act(async () => board().onAttempt(move('e7', 'e5', 'stale')));
  expect(await saved()).toBe(0);
  const { onAttempt } = board();
  const attempt = move('e7', 'e5');
  await act(async () => {
    onAttempt(attempt);
    onAttempt(attempt);
  });
  const [key] = await AsyncStorage.getAllKeys();
  expect(
    JSON.parse((await AsyncStorage.getItem(key ?? '')) ?? '').reviews,
  ).toHaveLength(1);
  await pause();
  expect(placed()).toBe(E4_E5_NF3);
  expect(board().policy.mode).toBe('movable');
});

test('a review moves on by itself through the positions left today', async () => {
  await open('Review Petrov Defense');
  const first = board().position.fen;
  await play('e7', 'e5');
  await pause();
  expect(board().position.fen).not.toBe(first);
  expect(board().policy.mode).toBe('movable');
});

test('an answer the device could not save can be saved again', async () => {
  await practice();
  jest
    .mocked(AsyncStorage.setItem)
    .mockImplementationOnce(() => Promise.reject(new Error('full')));
  await play('e7', 'e5');
  expect(screen.getByText('Answer not saved')).toBeOnTheScreen();
  await pause();
  expect(placed()).toBe(E4);
  expect(await saved()).toBe(0);
  await act(async () => press('Try saving again'));
  expect(placed()).toBe(E4_E5);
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
  await screen.findByTestId('opening-board');
  const titles = new Set<string>();
  // Two due moves and ten new ones, whichever opening they come from.
  for (let i = 0; i < 12; i++) {
    titles.add(String(screen.getByTestId('title').props.children));
    press('Options');
    expect(screen.queryByRole('button', { name: /^Choose from/ })).toBeNull();
    press('Flip board');
    press('Hint');
    await act(async () => press('Show move'));
    const [arrow] = board().presentation.arrows;
    if (!arrow) throw new Error('no move shown');
    await play(arrow.from, arrow.to);
    await pause();
    const next = screen.queryByRole('button', { name: /^Next: / });
    if (next) fireEvent.press(next);
  }
  expect(titles).toEqual(new Set(['Petrov Defense', 'London System']));
  press('Back to today’s practice');
  expect(router.back).toHaveBeenCalledTimes(1);
  mockParams = {};
});

test('analysis is for an account, and not while a move is asked for', async () => {
  await open('Learn Petrov Defense');
  press('Options');
  expect(screen.getByRole('button', { name: 'Flip board' })).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Analyse' })).toBeNull();
  screen.unmount();
  mockPhase = 'signed-in';
  await practice();
  press('Options');
  expect(screen.getByRole('button', { name: 'Flip board' })).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Analyse' })).toBeNull();
  screen.unmount();
  await open('Learn Petrov Defense');
  await pause();
  press('Options');
  press('Analyse');
  expect(mockOpenAnalysis.mock.calls[0][1]).toMatchObject({
    ply: 1,
    color: 'black',
  });
  mockPhase = 'error';
});
