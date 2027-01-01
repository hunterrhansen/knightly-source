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
async function open(name: string) {
  render(<OpeningsScreen />);
  fireEvent.press(await screen.findByRole('button', { name }));
}

async function practice() {
  await open('Learn Petrov Defense');
  fireEvent.press(screen.getByRole('button', { name: /^Choose from/ }));
  press('Practice');
  fireEvent.press(screen.getByRole('button', { name: /^1\. / }));
}

test('Learn plays both sides with their notes and saves nothing', async () => {
  await open('Learn Petrov Defense');
  mockBoards.opened = 0;
  for (let i = 0; i < 4; i++) press('Next move');
  expect(screen.getByText('You play Nf6')).toBeOnTheScreen();
  expect(
    screen.getByText('Attack e4 instead of defending e5.'),
  ).toBeOnTheScreen();
  press('Previous move');
  expect(screen.getByText('White plays Nf3')).toBeOnTheScreen();
  expect(board().position.fen).toContain(' b ');
  // One board throughout, so stepping never flickers.
  expect(mockBoards.opened).toBe(0);
  expect(await saved()).toBe(0);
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
  await screen.findByRole('button', { name: 'Continue' });
  const [key] = await AsyncStorage.getAllKeys();
  expect(
    JSON.parse((await AsyncStorage.getItem(key ?? '')) ?? '').reviews,
  ).toHaveLength(1);
  press('Continue');
  // White's Nf3 has been played, so it is Black's move again.
  expect(board().position.fen).toContain('5N2');
  expect(board().policy.mode).toBe('movable');
});

test('a review moves on through the positions left today', async () => {
  await open('Review Petrov Defense');
  const first = board().position.fen;
  await act(async () => board().onAttempt(move('d7', 'd6')));
  expect(await screen.findByText('Not your opening’s move')).toBeOnTheScreen();
  // The same position takes another try, and the answer is not given away.
  expect(screen.queryByText('You play e5')).toBeNull();
  press('Try again');
  expect(board().policy.mode).toBe('movable');
  await act(async () => board().onAttempt(move('e7', 'e5')));
  expect(screen.getByText('Solved with help')).toBeOnTheScreen();
  expect(screen.getByText('You play e5')).toBeOnTheScreen();
  expect(screen.getByText(/^Next review: /)).toBeOnTheScreen();
  press('Continue');
  expect(board().position.fen).not.toBe(first);
});

test('an answer the device could not save can be saved again', async () => {
  await practice();
  jest
    .mocked(AsyncStorage.setItem)
    .mockImplementationOnce(() => Promise.reject(new Error('full')));
  await act(async () => board().onAttempt(move('e7', 'e5')));
  expect(await screen.findByText('Answer not saved')).toBeOnTheScreen();
  expect(await saved()).toBe(0);
  press('Try saving again');
  expect(
    await screen.findByRole('button', { name: 'Continue' }),
  ).toBeOnTheScreen();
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
    expect(screen.queryByRole('button', { name: /^Choose from/ })).toBeNull();
    press('Hint');
    await act(async () => press('Show move'));
    press('Continue');
    const next = screen.queryByRole('button', { name: /^Next: / });
    if (next) fireEvent.press(next);
  }
  expect(titles).toEqual(new Set(['Petrov Defense', 'London System']));
  press('Back to today’s practice');
  expect(router.back).toHaveBeenCalledTimes(1);
  mockParams = {};
});

test('analysis opens an answered position without the rest of the line, for an account only', async () => {
  await practice();
  await act(async () => board().onAttempt(move('e7', 'e5')));
  expect(screen.queryByRole('button', { name: 'Analyse' })).toBeNull();
  screen.unmount();
  mockPhase = 'signed-in';
  await practice();
  expect(screen.queryByRole('button', { name: 'Analyse' })).toBeNull();
  await act(async () => board().onAttempt(move('e7', 'e5')));
  press('Analyse');
  expect(mockOpenAnalysis.mock.calls[0][1]).toMatchObject({
    san: ['e4', 'e5'],
    ply: 2,
    color: 'black',
  });
  mockPhase = 'error';
});
