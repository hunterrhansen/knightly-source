import {
  Button,
  Host,
  HStack,
  List,
  ProgressView,
  Section,
  Spacer,
  Text,
  VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  background,
  buttonStyle,
  font,
  foregroundStyle,
  frame,
  listRowBackground,
  listRowSeparator,
  listStyle,
  multilineTextAlignment,
  onAppear,
  padding,
  refreshable,
  scrollContentBackground,
  scrollDismissesKeyboard,
} from '@expo/ui/swift-ui/modifiers';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { GameFilters } from '../../lib/api/progress-contract';
import { useTheme } from '../../theme/theme';
import { scopeOptions } from './games-controls-types';
import { GamesHeader } from './games-header';
import {
  connectText,
  emptyText,
  filterKeys,
  filterLabel,
  groupGames,
} from './games-presentation';
import type { GamesViewProps } from './games-view-types';
import { NativeGameRow } from './native-game-row';

/** Older games load when a row this close to the end comes on screen. */
const ahead = 10;

/** Games on iPhone and iPad: a SwiftUI List, a section a day, under the
 * navigation bar that holds the search and the filters. */
export function GamesView({
  games,
  page,
  filters,
  search,
  onSearch,
  onFilters,
  onOpenGame,
  onAccounts,
  connected,
  importMessage,
  loading,
  refreshing,
  loadingMore,
  hasMore,
  error,
  olderError,
  filterError,
  onRetry,
  onRefresh,
  onLoadMore,
}: GamesViewProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const days = useMemo(() => groupGames(games), [games]);
  const activeKeys = filterKeys.filter(
    (key) => filters[key] && !(key === 'range' && filters[key] === 'all'),
  );
  const scope = scopeOptions.find((option) => option.value === filters.slips);
  const active = [
    ...(filters.rated === 'rated' ? ['Rated games'] : []),
    ...(scope ? [scope.label] : []),
    ...activeKeys.map((key) => filterLabel(key, filters[key] ?? '')),
  ];
  const q = search.trim() || undefined;
  const clear = () => onFilters({ q, rated: 'all' });

  const loadOlder = () => {
    if (hasMore && !loadingMore && !refreshing && !error) onLoadMore();
  };
  // The rows keep one pair of callbacks for life and read the latest here.
  const latest = useRef({ games, loadOlder, onOpenGame });
  useLayoutEffect(() => {
    latest.current = { games, loadOlder, onOpenGame };
  });
  const open = useCallback((id: number) => latest.current.onOpenGame(id), []);
  const shown = useCallback((id: number) => {
    const { games: all, loadOlder: load } = latest.current;
    if (all.slice(-ahead).some((game) => game.id === id)) load();
  }, []);

  const plain = [listRowBackground(colors.page), listRowSeparator('hidden')];
  const note = [
    font({ size: 14, textStyle: 'footnote', weight: 'medium' }),
    foregroundStyle(colors.inkMuted),
  ];
  const action = (label: string, onPress: () => void) => (
    <Button
      label={label}
      onPress={onPress}
      modifiers={[buttonStyle('borderless'), foregroundStyle(colors.brandText)]}
    />
  );
  const problem = error && (
    <VStack alignment="leading" spacing={8} modifiers={plain}>
      <Text modifiers={[foregroundStyle(colors.ink)]}>{error}</Text>
      {action('Retry games', onRetry)}
    </VStack>
  );
  const connect = connected === false && activeKeys.length === 0 && !q;
  const filtered = activeKeys.length > 0 || !!q;
  const [title, description] = connect
    ? connectText
    : emptyText(filtered, filters.slips);
  const spinner = (label: string, key: string, onShown?: () => void) => (
    <ProgressView
      key={key}
      modifiers={[
        accessibilityLabel(label),
        frame({ maxWidth: Number.POSITIVE_INFINITY }),
        padding({ vertical: 12 }),
        ...plain,
        ...(onShown ? [onAppear(onShown)] : []),
      ]}
    />
  );
  return (
    <>
      {/* First, so the navigation and tab bars follow its scrolling. */}
      <Host
        style={{ flex: 1, backgroundColor: colors.page }}
        colorScheme="dark"
        seedColor={colors.brandText}
      >
        <List
          modifiers={[
            listStyle('plain'),
            scrollContentBackground('hidden'),
            background(colors.page),
            scrollDismissesKeyboard('immediately'),
            refreshable(async () => {
              await onRefresh();
            }),
          ]}
        >
          {filterError && (
            <Text modifiers={[...note, ...plain]}>
              Invalid game filters. Showing all games.
            </Text>
          )}
          {active.length > 0 && (
            <HStack modifiers={plain}>
              <Text modifiers={note}>{active.join(' · ')}</Text>
              <Spacer />
              <Button
                label="Clear"
                onPress={clear}
                modifiers={[
                  buttonStyle('borderless'),
                  foregroundStyle(colors.brandText),
                  accessibilityLabel('Clear filters'),
                ]}
              />
            </HStack>
          )}
          {importMessage && (
            <Text modifiers={[...note, ...plain]}>{importMessage}</Text>
          )}
          {!olderError && problem}
          {loading && spinner('Loading games', 'loading')}
          {!loading && page && games.length === 0 && (
            <VStack
              spacing={8}
              modifiers={[
                frame({ maxWidth: Number.POSITIVE_INFINITY }),
                padding({ vertical: 32 }),
                multilineTextAlignment('center'),
                ...plain,
              ]}
            >
              <Text
                modifiers={[
                  font({ size: 20, textStyle: 'title3', weight: 'bold' }),
                  foregroundStyle(colors.ink),
                ]}
              >
                {title}
              </Text>
              <Text modifiers={note}>{description}</Text>
              {connect
                ? action('Connect account', onAccounts)
                : (filtered || filters.slips) &&
                  action('View all games', () => {
                    onSearch('');
                    onFilters({ rated: 'all' });
                  })}
            </VStack>
          )}
          {days.map((day) => (
            <Section key={day.key} title={day.title}>
              {day.games.map((game) => (
                <NativeGameRow
                  key={game.id}
                  game={game}
                  onOpen={open}
                  onShown={shown}
                />
              ))}
            </Section>
          ))}
          {olderError && problem
            ? problem
            : games.length > 0 && hasMore && !error
              ? // A new row after each page or refresh, so it asks again if the
                // list still ends on screen.
                spinner(
                  'Loading older games',
                  `older-${games.length}-${!!refreshing && !loadingMore}`,
                  loadOlder,
                )
              : games.length > 0 &&
                !hasMore &&
                page && (
                  <Text
                    modifiers={[
                      ...note,
                      frame({ maxWidth: Number.POSITIVE_INFINITY }),
                      ...plain,
                    ]}
                  >
                    {`${page.total.toLocaleString()} ${page.total === 1 ? 'game' : 'games'}`}
                  </Text>
                )}
        </List>
      </Host>
      <GamesHeader
        search={search}
        onSearch={onSearch}
        filters={filters}
        filterCount={active.length}
        connected={connected}
        onFilter={(key, value) =>
          onFilters({ ...filters, q, [key]: value } as GameFilters)
        }
        onClear={clear}
        onAccounts={onAccounts}
      />
    </>
  );
}
