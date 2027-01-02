import { fireEvent, render, screen } from '@testing-library/react-native';
import { dailyGame, replay } from './master-study';
import { DayCard } from './session-card';
import { sampleDay, sampleSession, todaySamples } from './today-samples';
import { TodayScreen } from './today-screen';
import type { TodayState } from './today-state';

jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ canGoBack: () => true }),
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
// The samples' day.
const now = new Date(2026, 9, 14, 12);
const gameLength = replay(dailyGame(now)).moves.length;
const { ready, done } = sampleSession;
const setup = (
  state: TodayState,
  session: Partial<Parameters<typeof TodayScreen>[0]> = ready,
) => {
  const actions = {
    open: jest.fn(),
    connectGames: jest.fn(),
    retry: jest.fn(),
  };
  const view = render(
    <TodayScreen state={state} actions={actions} now={now} {...session} />,
  );
  return { actions, view };
};
const press = (name: string | RegExp) =>
  fireEvent.press(screen.getByRole('button', { name }));

test('one button starts with the positions from your games, and each step opens directly', () => {
  const { actions } = setup(todaySamples.Ready);
  press('Start');
  expect(actions.open).toHaveBeenLastCalledWith('/practice?mode=lesson');
  press(/^Openings\. Modern Defense, 9 moves\./);
  expect(actions.open).toHaveBeenLastCalledWith('/openings?today=1');
  press(/^Master game\./);
  expect(actions.open).toHaveBeenLastCalledWith('/master-study');
});

test('another day is there to read, and Today comes back to the practice', () => {
  setup(todaySamples.Ready, {
    ...ready,
    dayCard: (date, today) => (
      <DayCard detail={sampleDay(date, today)} today={today} />
    ),
  });
  // Choosing from the whole month folds it back over the day.
  press(/Show the whole month/);
  press(/^Tuesday, October 13/);
  expect(
    screen.getByRole('button', { name: /Show the whole month/ }),
  ).toBeTruthy();
  expect(screen.getByText('Night 12 of your streak')).toBeTruthy();
  expect(
    screen.getByLabelText('Your mistakes. 8 of 10 right. Done'),
  ).toBeTruthy();
  expect(screen.getByLabelText(/^Master game\..*Started$/)).toBeTruthy();
  expect(screen.getByLabelText('Your games. 3 games, 2 won')).toBeTruthy();
  // An old day cannot be practiced afterwards.
  expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
  press(/^Thursday, October 15/);
  expect(screen.getByText(/^Planned so far\./)).toBeTruthy();
  expect(screen.getByText('6 positions due for review')).toBeTruthy();
  press(/^Wednesday, October 14/);
  expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
});

test('Continue goes to the first unfinished step', () => {
  const lessonDone = todaySamples.Done;
  const { actions, view } = setup(lessonDone);
  expect(
    screen.getByRole('button', { name: /^Your mistakes.*Done$/ }),
  ).toBeTruthy();
  press('Continue');
  expect(actions.open).toHaveBeenLastCalledWith('/openings?today=1');
  view.rerender(
    <TodayScreen
      state={lessonDone}
      actions={actions}
      now={now}
      {...done}
      gamePly={gameLength - 1}
    />,
  );
  press('Continue');
  expect(actions.open).toHaveBeenLastCalledWith('/master-study');
});

test('a finished day says how it went and when each answer comes back', () => {
  const { actions } = setup(todaySamples.Done, {
    ...done,
    gamePly: gameLength,
  });
  expect(screen.getByText('Done for today')).toBeTruthy();
  expect(
    screen.getByText('8 of 10 positions right. You kept your 13-day streak.'),
  ).toBeTruthy();
  const rows = screen
    .getAllByText(/you missed|you found|moves, Modern Defense/)
    .map((row) => row.props.children);
  expect(rows).toEqual([
    '2 positions you missed',
    '9 moves, Modern Defense',
    '8 positions you found',
  ]);
  expect(screen.getByText('Tomorrow')).toBeTruthy();
  press('Review your latest game');
  expect(actions.open).toHaveBeenLastCalledWith('/review/42');
});

test('openings and the master game stay available without games or a connection', () => {
  const unstarted = {
    started: false,
    studying: [],
    answered: 0,
    left: 0,
    returning: [],
  };
  const { actions, view } = setup(todaySamples.New, {
    openings: unstarted,
    gamePly: 0,
  });
  press(/^Your mistakes\. Connect your games/);
  expect(actions.connectGames).toHaveBeenCalledTimes(1);
  press(/^Openings\. Choose one to learn/);
  expect(actions.open).toHaveBeenLastCalledWith('/openings');
  // Invitations never hold up the day.
  press('Start');
  expect(actions.open).toHaveBeenLastCalledWith('/master-study');
  view.rerender(
    <TodayScreen
      state={todaySamples.Error}
      actions={actions}
      now={now}
      {...ready}
      deck={undefined}
    />,
  );
  press('Retry');
  expect(actions.retry).toHaveBeenCalledTimes(1);
  press('Start');
  expect(actions.open).toHaveBeenLastCalledWith('/openings?today=1');
});

test('extra practice can keep to one theme once the lesson is finished', () => {
  const { actions } = setup(todaySamples.Done, {
    ...done,
    gamePly: gameLength,
  });
  press('Options');
  fireEvent(screen.getByLabelText('Puzzle theme'), 'valueChange', 'fork');
  press('Close options');
  press('Practice: Forks');
  expect(actions.open).toHaveBeenLastCalledWith(
    '/practice?mode=extra&theme=fork',
  );
  // Choosing an opening takes the theme's place.
  press('Options');
  fireEvent(screen.getByLabelText('Opening'), 'valueChange', 'caro-kann-black');
  press('Close options');
  press('Practice: Caro-Kann Defense');
  expect(actions.open).toHaveBeenLastCalledWith(
    '/practice?mode=extra&theme=caro-kann-black',
  );
});

test('the openings you study can be practiced together', () => {
  const { actions } = setup(todaySamples.Done, {
    ...done,
    gamePly: gameLength,
    openings: {
      ...sampleSession.done.openings,
      studying: ['london-white', 'modern-black'],
    },
  });
  press('Options');
  fireEvent(
    screen.getByLabelText('Opening'),
    'valueChange',
    'london-white,modern-black',
  );
  press('Close options');
  press('Practice: Your openings');
  expect(actions.open).toHaveBeenLastCalledWith(
    '/practice?mode=extra&theme=london-white,modern-black',
  );
});
