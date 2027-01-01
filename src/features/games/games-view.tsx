import { Fragment, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import type { GamesPage } from '../../lib/api/import-contract';
import type { GameFilters } from '../../lib/api/progress-contract';
import { createStyles, useTheme } from '../../theme/theme';
import {
  ActionIcon,
  Card,
  ListItem,
  NavigationHeader,
  Screen,
  ScreenContent,
  ScreenHeader,
} from '../../ui';
import { GameRow } from './game-row';
import { GamesControls } from './games-controls';
import { GamesEmpty } from './games-empty';
import { GamesFilters } from './games-filters';
import {
  filterKeys,
  filterLabel,
  type GamesFilterDraft,
  groupGames,
  weekSummary,
} from './games-presentation';
import type { GamesViewProps } from './games-view-types';
import { SlipChip } from './slip-chip';

/** The last seven days at a glance: games, moves that slipped and where they
 * are on the watch. Absent while none of those games is analysed. */
function WeekCard({ week }: { week: GamesPage['week'] }) {
  const styles = useStyles();
  const summary = weekSummary(week);
  if (!summary) return null;
  return (
    <Card eyebrow={summary.eyebrow} title={summary.title}>
      <View style={styles.weekChips}>
        {summary.chips.map((chip) => (
          <SlipChip key={chip.tone} tone={chip.tone} label={chip.label} />
        ))}
      </View>
    </Card>
  );
}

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
  filterError,
  onRetry,
  onRefresh,
  onLoadMore,
  onClose,
}: GamesViewProps) {
  const styles = useStyles();
  const { theme } = useTheme();
  const [showFilters, setShowFilters] = useState(false);
  const activeKeys = filterKeys.filter(
    (key) => filters[key] && !(key === 'range' && filters[key] === 'all'),
  );
  const filtered = activeKeys.length > 0 || !!search.trim();
  const groups = groupGames(games);
  function remove(key: keyof GameFilters) {
    onFilters({ ...filters, [key]: undefined });
  }
  function apply(draft: GamesFilterDraft) {
    onFilters({
      q: search.trim() || undefined,
      slips: filters.slips,
      rated: filters.rated,
      ...draft,
    });
    setShowFilters(false);
  }
  return (
    <Screen
      scrollViewProps={{
        contentInsetAdjustmentBehavior:
          Platform.OS === 'web' ? 'never' : 'automatic',
        keyboardDismissMode: 'interactive',
        // SwiftUI hosts own their input taps; RN must not immediately dismiss them.
        keyboardShouldPersistTaps: 'always',
        automaticallyAdjustKeyboardInsets: Platform.OS === 'ios',
        refreshControl: (
          <RefreshControl
            refreshing={!!refreshing && !loadingMore && !loading}
            onRefresh={onRefresh}
            tintColor={theme.colors.brandText}
          />
        ),
      }}
    >
      {Platform.OS === 'web' ? (
        <ScreenHeader
          title="Games"
          titleMode="flex"
          startAction={
            onClose && {
              label: 'Back',
              onPress: onClose,
              content: (
                <ActionIcon name="back" color={theme.colors.brandText} />
              ),
            }
          }
        />
      ) : (
        <NavigationHeader title="Games" />
      )}
      <ScreenContent style={styles.content}>
        {filterError && (
          <Text accessibilityRole="alert" style={styles.quiet}>
            Invalid game filters. Showing all games.
          </Text>
        )}
        <WeekCard week={page?.week} />
        <GamesControls
          search={search}
          onSearch={onSearch}
          scope={filters.slips ?? 'all'}
          onScope={(scope) =>
            onFilters({
              ...filters,
              slips: scope === 'all' ? undefined : scope,
            })
          }
          filterCount={activeKeys.length}
          onFilters={() => setShowFilters(true)}
        />
        {(activeKeys.length > 0 || filters.rated === 'rated') && (
          <View style={styles.chips}>
            {filters.rated === 'rated' && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove rated games filter"
                onPress={() => onFilters({ ...filters, rated: 'all' })}
                style={styles.chip}
              >
                <Text style={styles.chipLabel}>Rated games ×</Text>
              </Pressable>
            )}
            {activeKeys.map((key) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${filterLabel(key, filters[key] ?? '')} filter`}
                onPress={() => remove(key)}
                style={styles.chip}
              >
                <Text style={styles.chipLabel}>
                  {filterLabel(key, filters[key] ?? '')} ×
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        <View style={styles.syncRow}>
          <Text style={styles.syncText}>
            {importMessage ??
              (page
                ? `${page.total.toLocaleString()} ${page.total === 1 ? 'game' : 'games'}${refreshing ? ' · Updating…' : ''}`
                : 'Your game history')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onAccounts}
            style={styles.quietAction}
          >
            <Text style={styles.link}>
              {connected === false ? 'Connect account' : 'Accounts & sync'}
            </Text>
          </Pressable>
        </View>
        {loading && (
          <View style={styles.loading}>
            <ActivityIndicator
              color={theme.colors.brandText}
              accessibilityLabel="Loading games"
            />
            <Text style={styles.quiet}>Loading your games…</Text>
          </View>
        )}
        {error && (
          <View style={styles.state}>
            <Text accessibilityRole="alert" style={styles.body}>
              {error}
            </Text>
            <ListItem label="Retry games" onPress={onRetry} />
          </View>
        )}
        {page && !games.length && (
          <GamesEmpty
            connected={connected}
            filtered={filtered}
            slips={filters.slips}
            onAccounts={onAccounts}
            onViewAll={() => {
              onSearch('');
              onFilters({ rated: 'all' });
            }}
          />
        )}
        {groups.map((group) => (
          <View key={group.key} style={styles.dayGroup}>
            <Text accessibilityRole="header" style={styles.groupTitle}>
              {group.title}
            </Text>
            {group.games.map((game, index) => (
              <Fragment key={game.id}>
                {index > 0 && (
                  <View pointerEvents="none" style={styles.rowDivider} />
                )}
                <GameRow game={game} onPress={() => onOpenGame(game.id)} />
              </Fragment>
            ))}
          </View>
        ))}
        {hasMore && (
          <ListItem
            label={loadingMore ? 'Loading older games…' : 'Load older games'}
            onPress={onLoadMore}
            disabled={!!loadingMore || !!refreshing}
          />
        )}
        {games.length > 0 && page && (
          <Text style={styles.syncText}>
            {games.length.toLocaleString()} of {page.total.toLocaleString()}{' '}
            games
          </Text>
        )}
        {showFilters && (
          <GamesFilters
            value={{
              speed: filters.speed,
              result: filters.result,
              color: filters.color,
              range: filters.range === 'all' ? undefined : filters.range,
              kpi: filters.kpi,
              review_status: filters.review_status,
            }}
            onApply={apply}
            onCancel={() => setShowFilters(false)}
          />
        )}
      </ScreenContent>
    </Screen>
  );
}

const useStyles = createStyles((theme) => ({
  content: { gap: theme.spacing.md },
  body: {
    ...theme.typography.body,
    fontSize: theme.typography.size.body,
    color: theme.colors.ink,
  },
  quiet: {
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
    color: theme.colors.inkMuted,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: theme.radius.control,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceMuted,
  },
  chipLabel: {
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
    color: theme.colors.ink,
  },
  syncRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  syncText: {
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
    color: theme.colors.inkMuted,
    flexShrink: 1,
  },
  quietAction: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: theme.spacing.sm,
  },
  link: {
    ...theme.typography.bold,
    fontSize: theme.typography.size.small,
    color: theme.colors.brandText,
  },
  state: { gap: theme.spacing.sm },
  loading: {
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
    alignItems: 'center',
  },
  dayGroup: { gap: 0 },
  // Like an iOS plain list: a quiet section title over a full-width line.
  groupTitle: {
    ...theme.typography.bold,
    fontSize: theme.typography.size.small,
    color: theme.colors.inkMuted,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.line,
  },
  // Separators start after the badge, as in Contacts.
  rowDivider: {
    height: 1,
    marginLeft: 40 + 12 + theme.spacing.xs,
    backgroundColor: theme.colors.line,
  },
  weekChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
}));
