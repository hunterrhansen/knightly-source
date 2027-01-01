import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type { GameSummary } from '../../lib/api/import-contract';
import { GamesView } from './games-view';
import type { GamesViewProps } from './games-view-types';

const mockBar = { setText: jest.fn() };
let mockSearch: {
  ref: (bar: typeof mockBar | null) => void;
  onChangeText: (event: { nativeEvent: { text: string } }) => void;
};
jest.mock('expo-router', () => {
  const { Pressable, Text } = require('react-native');
  const Pass = ({ children }: { children?: ReactNode }) => children ?? null;
  const MenuAction = (props: {
    children: string;
    isOn?: boolean;
    hidden?: boolean;
    onPress: () => void;
  }) =>
    props.hidden ? null : (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: !!props.isOn }}
        onPress={props.onPress}
      >
        <Text>{props.children}</Text>
      </Pressable>
    );
  return {
    Stack: {
      Screen: () => null,
      SearchBar: (props: typeof mockSearch) => {
        mockSearch = props;
        return null;
      },
      Toolbar: Object.assign(Pass, { Menu: Pass, MenuAction }),
    },
    useRouter: () => ({ canGoBack: () => true }),
  };
});

const game: GameSummary = {
  id: 4,
  opponent: 'Opponent',
  played_at: null,
  speed: 'rapid',
  outcome: 'win',
  analysed: false,
  accuracy: null,
  color: null,
  reviewed_at: null,
};
const props: GamesViewProps = {
  games: [game],
  page: { total: 80, page: 1, page_size: 50, games: [game] },
  filters: { rated: 'all' },
  search: '',
  onSearch: jest.fn(),
  onFilters: jest.fn(),
  onOpenGame: jest.fn(),
  onAccounts: jest.fn(),
  onRetry: jest.fn(),
  onRefresh: jest.fn(),
  onLoadMore: jest.fn(),
};
beforeEach(() => jest.clearAllMocks());

test('the navigation search shows a search set elsewhere and is never written over while typing', () => {
  const view = render(<GamesView {...props} search="London" />);
  // The bar mounts after the screen, and hands over its commands again on
  // every render of the header.
  act(() => mockSearch.ref(mockBar));
  expect(mockBar.setText.mock.calls).toEqual([['London']]);
  act(() =>
    mockSearch.onChangeText({ nativeEvent: { text: 'London System' } }),
  );
  expect(props.onSearch).toHaveBeenCalledWith('London System');
  act(() => mockSearch.ref(mockBar));
  view.rerender(<GamesView {...props} search="London System" />);
  expect(mockBar.setText).toHaveBeenCalledTimes(1);
  view.rerender(<GamesView {...props} search="" />);
  expect(mockBar.setText).toHaveBeenLastCalledWith('');
});

test('a filter chosen in the menu applies at once and keeps the search and the other filters', () => {
  render(
    <GamesView
      {...props}
      search="London "
      filters={{ rated: 'rated', color: 'black' }}
    />,
  );
  fireEvent.press(screen.getByRole('radio', { name: 'Wins' }));
  expect(props.onFilters).toHaveBeenLastCalledWith({
    rated: 'rated',
    color: 'black',
    q: 'London',
    result: 'win',
  });
  expect(
    screen.getByRole('radio', { name: 'As Black', checked: true }),
  ).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: 'Clear filters' }));
  expect(props.onFilters).toHaveBeenLastCalledWith({
    rated: 'all',
    q: 'London',
  });
});

test('reaching the end loads older games once, and not again after a failure until Retry', () => {
  const list = () =>
    screen.UNSAFE_getByType(require('react-native').SectionList);
  const view = render(<GamesView {...props} hasMore />);
  act(() => list().props.onEndReached());
  expect(props.onLoadMore).toHaveBeenCalledTimes(1);
  view.rerender(<GamesView {...props} hasMore loadingMore />);
  act(() => list().props.onEndReached());
  view.rerender(
    <GamesView
      {...props}
      hasMore
      error="Older games could not load."
      olderError
    />,
  );
  act(() => list().props.onEndReached());
  expect(props.onLoadMore).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: /vs Opponent/ })).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: /Retry games/ }));
  expect(props.onRetry).toHaveBeenCalledTimes(1);
});
