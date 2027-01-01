import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Chess } from 'chess.js';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';
import type { BoardProps } from '../../chess/board';
import { mergeRuns, totals } from '../../lib/api/study-sync';
import mates from './mates.json';
import { OfflineStudyScreen } from './offline-study-screen';

const mockStore = new Map<string, string>();
jest.mock('../../lib/study-store', () => ({
  updateStudy: async (key: string, edit: (old: string | null) => string) =>
    mockStore.set(key, edit(mockStore.get(key) ?? null)),
}));
jest.mock('../../lib/auth/auth-provider', () => ({
  useFoundation: () => ({ phase: 'error' }),
}));
jest.mock('expo-router', () => ({
  router: {},
  Stack: {
    Screen: () => null,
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
  useRouter: () => ({ canGoBack: () => true }),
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
jest.mock('../../chess/board', () => ({
  ...jest.requireActual('../../chess/board'),
  Chessboard: (props: BoardProps) => {
    const { View } = require('react-native');
    return <View testID="board" {...props} />;
  },
}));
test('all 100 positions are distinct with one mating move', () => {
  expect(new Set(mates).size).toBe(100);
  for (const fen of mates) {
    const game = new Chess(fen);
    expect(game.moves().filter((m) => m.endsWith('#'))).toHaveLength(1);
  }
});
test('replayed and out-of-order uploads from two devices retain daily totals', () => {
  const phone = {
    day: '2026-12-29',
    id: 'a',
    seconds: 500,
    ply: 35,
    solved: 8,
  };
  const laptop = { ...phone, id: 'b', seconds: 400, ply: 15, solved: 2 };
  const merged = mergeRuns(
    [phone],
    [
      laptop,
      phone,
      { ...phone, ply: 10, seconds: 1 },
      { ...phone, day: '2026-12-28' },
    ],
  );
  expect(totals(mergeRuns(merged, merged), phone.day)).toEqual({
    seconds: 900,
    ply: 35,
    solved: 10,
  });
  expect(() => mergeRuns(merged, [{ ...phone, seconds: -1 }])).toThrow();
});
const press = (name: string) =>
  fireEvent.press(screen.getByRole('button', { name }));
test('guest resumes without a backend and can solve a puzzle', async () => {
  const view = render(<OfflineStudyScreen />);
  await screen.findByText(/Guest ·/);
  press('Study the game');
  press('Next move');
  await waitFor(() =>
    expect(screen.getByTestId('board').props.position.id).toBe('1'),
  );
  view.unmount();
  render(<OfflineStudyScreen />);
  await screen.findByText('Resume game');
  press('Resume game');
  expect(screen.getByTestId('board').props.position.id).toBe('1');
});
test('timer pauses and a mating move counts once', async () => {
  jest.useFakeTimers();
  const previous = AppState.currentState;
  try {
    AppState.currentState = 'active';
    render(<OfflineStudyScreen />);
    await screen.findByText(/Guest ·/);
    press('Practice puzzles');
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    press('Options');
    press('Pause');
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.getByText(/14:58 left/)).toBeTruthy();
    press('Resume');
    const board = screen.getByTestId('board');
    const { fen, id } = board.props.position;
    const move = new Chess(fen)
      .moves({ verbose: true })
      .find((m) => m.san.endsWith('#'));
    await act(async () => {
      fireEvent(board, 'attempt', { ...move, positionId: id });
    });
    expect(screen.getByText(/1 solved/)).toBeTruthy();
    press('Continue');
    expect(screen.getByTestId('board').props.position.id).not.toBe(id);
  } finally {
    AppState.currentState = previous;
    jest.useRealTimers();
  }
});
test('a missed puzzle can be retried, and a shown answer is not counted as solved', async () => {
  render(<OfflineStudyScreen />);
  await screen.findByText(/Guest ·/);
  const solved = Number(
    /(\d+) solved/.exec(
      screen.getByText(/solved/).props.children.join(''),
    )?.[1],
  );
  press('Practice puzzles');
  const miss = async () => {
    const board = screen.getByTestId('board');
    const { fen, id } = board.props.position;
    const move = new Chess(fen)
      .moves({ verbose: true })
      .find((m) => !m.san.endsWith('#'));
    await act(async () => {
      fireEvent(board, 'attempt', { ...move, positionId: id, attemptId: 'a' });
    });
  };
  await miss();
  press('Try again');
  expect(screen.getByText(/to move/)).toBeTruthy();
  await miss();
  press('Solution');
  expect(screen.getByText(`${solved} solved`)).toBeTruthy();
});
