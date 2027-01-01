import { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  Text,
  View,
} from 'react-native';
import type { GameFilters } from '../../lib/api/progress-contract';
import { createStyles, useTheme } from '../../theme/theme';
import { ListItem } from '../../ui';
import { GameRow } from './game-row';
import { scopeOptions } from './games-controls-types';
import { GamesEmpty } from './games-empty';
import { GamesHeader } from './games-header';
import { filterKeys, filterLabel, groupGames } from './games-presentation';
import type { GamesViewProps } from './games-view-types';

/** Games on iPhone and iPad: one list under the navigation bar, which holds
 * the search and the filters. Older games load as the end comes near. */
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
  const styles = useStyles();
  const { theme } = useTheme();
  const sections = useMemo(
    () =>
      groupGames(games).map((group) => ({
        key: group.key,
        title: group.title,
        data: group.games,
      })),
    [games],
  );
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
  const problem = error && (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={styles.body}>
        {error}
      </Text>
      <ListItem label="Retry games" onPress={onRetry} />
    </View>
  );
  return (
    <>
      {/* First, so the navigation and tab bars follow its scrolling. */}
      <SectionList
        style={styles.list}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled
        sections={sections}
        keyExtractor={(game) => String(game.id)}
        renderItem={({ item }) => (
          <GameRow game={item} onPress={() => onOpenGame(item.id)} />
        )}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={styles.section}>
            {section.title}
          </Text>
        )}
        ItemSeparatorComponent={Divider}
        refreshControl={
          <RefreshControl
            refreshing={!!refreshing && !loadingMore && !loading}
            onRefresh={onRefresh}
            tintColor={theme.colors.brandText}
          />
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (hasMore && !loadingMore && !refreshing && !error) onLoadMore();
        }}
        ListHeaderComponent={
          <>
            {filterError && (
              <Text accessibilityRole="alert" style={styles.status}>
                Invalid game filters. Showing all games.
              </Text>
            )}
            {active.length > 0 && (
              <View style={styles.active}>
                <Text style={styles.activeText}>{active.join(' · ')}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear filters"
                  onPress={clear}
                  style={styles.clear}
                >
                  <Text style={styles.link}>Clear</Text>
                </Pressable>
              </View>
            )}
            {importMessage && (
              <Text style={styles.status}>{importMessage}</Text>
            )}
            {!olderError && problem}
          </>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator
              style={styles.loading}
              color={theme.colors.brandText}
              accessibilityLabel="Loading games"
            />
          ) : page ? (
            <View style={styles.notice}>
              <GamesEmpty
                connected={connected}
                filtered={activeKeys.length > 0 || !!q}
                slips={filters.slips}
                onAccounts={onAccounts}
                onViewAll={() => {
                  onSearch('');
                  onFilters({ rated: 'all' });
                }}
              />
            </View>
          ) : null
        }
        ListFooterComponent={
          olderError && problem ? (
            problem
          ) : loadingMore ? (
            <ActivityIndicator
              style={styles.loading}
              color={theme.colors.brandText}
              accessibilityLabel="Loading older games"
            />
          ) : games.length > 0 && !hasMore && page ? (
            <Text style={styles.count}>
              {`${page.total.toLocaleString()} ${page.total === 1 ? 'game' : 'games'}`}
            </Text>
          ) : null
        }
      />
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

function Divider() {
  const styles = useStyles();
  return <View pointerEvents="none" style={styles.divider} />;
}

const useStyles = createStyles((theme) => {
  const small = {
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
    color: theme.colors.inkMuted,
  };
  const row = {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  };
  return {
    list: { flex: 1, backgroundColor: theme.colors.page },
    section: {
      ...small,
      ...theme.typography.bold,
      ...row,
      // Opaque: rows pass beneath it while it is held at the top.
      backgroundColor: theme.colors.page,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.line,
    },
    // Starts after the avatar, as in Contacts.
    divider: {
      height: 1,
      marginLeft: theme.spacing.md + 40 + 12,
      backgroundColor: theme.colors.line,
    },
    status: { ...small, ...row },
    count: { ...small, ...row, textAlign: 'center' as const },
    active: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
    },
    activeText: { ...small, flex: 1 },
    clear: { minHeight: 44, justifyContent: 'center' as const },
    link: {
      ...theme.typography.bold,
      fontSize: theme.typography.size.small,
      color: theme.colors.brandText,
    },
    notice: { padding: theme.spacing.md, gap: theme.spacing.sm },
    body: {
      ...theme.typography.body,
      fontSize: theme.typography.size.body,
      color: theme.colors.ink,
    },
    loading: { padding: theme.spacing.lg },
  };
});
