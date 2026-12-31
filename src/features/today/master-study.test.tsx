import { fireEvent, render, screen } from '@testing-library/react-native';
import type { BoardProps } from '../../chess/board';
import {
  dailyGame,
  library,
  openings,
  replay,
  studySide,
} from './master-study';
import { MasterStudyScreen } from './master-study-screen';

jest.mock('expo-router', () => ({
  router: {},
  Stack: { Screen: () => null },
  useRouter: () => ({ canGoBack: () => true }),
}));
jest.mock('../../chess/board', () => ({
  Chessboard: (props: BoardProps) => {
    const { View } = require('react-native');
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
test('switch repertoires, replay, guess, retry and finish', () => {
  const finish = jest.fn();
  render(
    <MasterStudyScreen
      saved={{
        resume: 0,
        record: () => {},
        finish: { label: 'Back to today’s practice', onPress: finish },
        exit: () => {},
      }}
    />,
  );
  const press = (name: string) =>
    fireEvent.press(screen.getByRole('button', { name }));
  const board = () => screen.getByTestId('board');
  press('Browse all 70 games');
  press('London');
  press('Carlsen – Anand · 2016');
  expect(board().props.orientation).toBe('w');
  const advance = (count: number) => {
    for (let i = 0; i < count; i++) press('Next move');
  };
  expect(board().props.position.id).toBe('0');
  advance(1);
  press('Previous');
  advance(18);
  expect(screen.queryByText('Next move')).toBeNull();
  const guess = (from: string, to: string) =>
    fireEvent(board(), 'attempt', {
      positionId: board().props.position.id,
      from,
      to,
    });
  guess('e1', 'g1');
  expect(screen.getByText(/You chose O-O/)).toBeTruthy();
  press('Try again');
  guess('d1', 'a4');
  expect(screen.getByText(/You found it/)).toBeTruthy();
  advance(12);
  expect(board().props.position.id).toBe('30');
  press('Reveal move');
  expect(screen.getByText(/Carlsen played Rfc1/)).toBeTruthy();
  advance(17);
  expect(board().props.position.id).toBe('47');
  expect(screen.getByText(/Carlsen won/)).toBeTruthy();
  press('Back to today’s practice');
  expect(finish).toHaveBeenCalledTimes(1);
});
