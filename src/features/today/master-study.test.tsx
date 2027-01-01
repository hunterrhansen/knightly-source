import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type { BoardProps } from '../../chess/board';
import type { AnalysisStart } from '../../lib/analysis-start';
import {
  dailyGame,
  library,
  openings,
  replay,
  studySide,
} from './master-study';
import { MasterStudyScreen } from './master-study-screen';

const mockBoards = { opened: 0 };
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
    const { useEffect } = require('react');
    useEffect(() => {
      mockBoards.opened += 1;
    }, []);
    return <View testID="board" {...props} />;
  },
}));

test('daily study alternates sides and exhausts each side before repeating', () => {
  const cycle = Array.from({ length: 80 }, (_, i) =>
    dailyGame(new Date(2026, 2, 1 + i)),
  );
  expect(new Set(cycle)).toEqual(new Set(library));
  expect(new Set(library.map((g) => g.score)).size).toBe(70);
  for (const [i, game] of cycle.entries()) {
    if (i) expect(studySide(game)).not.toBe(studySide(cycle[i - 1] ?? game));
  }
  const white = cycle.filter((g) => studySide(g) === 'w');
  const black = cycle.filter((g) => studySide(g) === 'b');
  expect(new Set(white).size).toBe(40);
  expect(new Set(black.slice(0, 30)).size).toBe(30);
  expect(black.slice(30)).toEqual(black.slice(0, 10));
  expect(new Set(black.slice(0, 3).map((g) => g.opening)).size).toBe(3);
  for (const name of openings)
    expect(library.filter((g) => g.opening === name)).toHaveLength(
      name === 'London' ? 40 : 10,
    );
});
test('each game has two legal decisions on the repertoire side', () => {
  for (const game of library) {
    const { points, moves } = replay(game);
    expect(points).toHaveLength(2);
    for (const p of points)
      expect(moves[p]?.color).toBe(game.opening === 'London' ? 'w' : 'b');
  }
});
const lesson = (more = {}) => ({
  resume: 0,
  record: () => {},
  finish: { label: 'Back to today’s practice', short: 'Done', onPress() {} },
  exit: () => {},
  ...more,
});
const press = (name: string) =>
  fireEvent.press(screen.getByRole('button', { name }));
const board = () => screen.getByTestId('board');
const advance = (count: number) => {
  for (let i = 0; i < count; i++) press('Next move');
};
const guess = (from: string, to: string) =>
  fireEvent(board(), 'attempt', {
    attemptId: `${from}${to}`,
    positionId: board().props.position.id,
    from,
    to,
  });
function studyCarlsen(saved = {}, onAnalyse?: (start: AnalysisStart) => void) {
  render(<MasterStudyScreen saved={lesson(saved)} onAnalyse={onAnalyse} />);
  press('Options');
  press('Browse all 70 games');
  press('London');
  press('Carlsen – Anand · 2016');
}

test('switch repertoires, replay, guess, retry and finish', () => {
  const finish = jest.fn();
  studyCarlsen({
    finish: {
      label: 'Back to today’s practice',
      short: 'Done',
      onPress: finish,
    },
  });
  expect(board().props.orientation).toBe('w');
  expect(board().props.position.id).toBe('0');
  advance(1);
  press('Previous move');
  advance(18);
  expect(screen.queryByRole('button', { name: 'Next move' })).toBeNull();
  guess('e1', 'g1');
  expect(screen.getByText(/You chose O-O/)).toBeTruthy();
  // The board takes another try from the same position.
  expect(board().props.feedback.attemptId).toBe('e1g1');
  expect(board().props.position.id).toBe('18');
  guess('d1', 'a4');
  expect(screen.getByText(/You found it/)).toBeTruthy();
  expect(board().props.position.id).toBe('19');
  advance(11);
  expect(board().props.position.id).toBe('30');
  press('Reveal move');
  expect(screen.getByText(/Carlsen played Rfc1/)).toBeTruthy();
  advance(16);
  expect(board().props.position.id).toBe('47');
  expect(screen.getByText(/Carlsen won/)).toBeTruthy();
  press('Back to today’s practice');
  expect(finish).toHaveBeenCalledTimes(1);
});
test('stepping through a game keeps one board on screen', () => {
  studyCarlsen();
  mockBoards.opened = 0;
  advance(6);
  press('Previous move');
  expect(board().props.position.id).toBe('5');
  expect(mockBoards.opened).toBe(0);
});
test('analysis opens at the move on the board without giving away later moves', () => {
  const onAnalyse = jest.fn();
  studyCarlsen({}, onAnalyse);
  advance(4);
  press('Previous move');
  press('Options');
  press('Analyse');
  const start = onAnalyse.mock.calls[0][0];
  expect(start).toMatchObject({ ply: 3, color: 'white' });
  expect(start.san).toHaveLength(4);
});
