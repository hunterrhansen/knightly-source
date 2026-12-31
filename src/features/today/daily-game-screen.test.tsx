import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { DailyGameScreen } from './daily-game-screen';
import { localDay, useGameProgress } from './use-study-progress';

const mockStore = new Map<string, string>();
jest.mock('../../lib/study-store', () => ({
  readStudy: async (key: string) => mockStore.get(key) ?? null,
  updateStudy: async (key: string, edit: (old: string | null) => string) =>
    mockStore.set(key, edit(mockStore.get(key) ?? null)),
}));
const mockOwner = 'one';
jest.mock('../../lib/auth/auth-provider', () => ({
  useFoundation: () => ({
    study: { owner: mockOwner, token: async () => null },
  }),
}));
jest.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: jest.fn() },
  Stack: { Screen: () => null },
  useRouter: () => ({ canGoBack: () => true }),
  useFocusEffect: (effect: () => void) =>
    jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('../../chess/board', () => {
  const { View } = require('react-native');
  return { Chessboard: (props: object) => <View testID="board" {...props} /> };
});

const followed = async (owner: string) => {
  const today = localDay(new Date());
  const { result } = renderHook(() => useGameProgress(owner, today));
  await waitFor(() => expect(result.current).toBeDefined());
  return result.current;
};

test('the day’s game resumes where it stopped, and Today sees it for that account only', async () => {
  const view = render(<DailyGameScreen />);
  const next = await screen.findByRole('button', { name: 'Next move' });
  await act(async () => fireEvent.press(next));
  view.unmount();
  expect(await followed('one')).toBe(1);
  expect(await followed('two')).toBe(0);
  render(<DailyGameScreen />);
  await screen.findByRole('button', { name: 'Next move' });
  expect(screen.getByTestId('board').props.position.id).toBe('1');
});
