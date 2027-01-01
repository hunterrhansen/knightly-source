import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import type { GameSummary } from '../../lib/api/import-contract';
import { createStyles } from '../../theme/theme';
import { Avatar } from '../../ui';
import { gameRowText } from './games-presentation';
import { SlipChip } from './slip-chip';

/** The web's and Android's row: result badge, opponent, one line of details,
 * status. iPhone and iPad draw theirs in SwiftUI (native-game-row.tsx). */
export function GameRow({
  game,
  onPress,
}: {
  game: GameSummary;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  const { label, hint, letter, details, slip, status } = gameRowText(game);
  const lines = fontScale >= 1.4 ? undefined : 1;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.gameRow,
        pressed && styles.pressed,
        focused && styles.focused,
      ]}
    >
      <View
        style={styles.leading}
        accessible={false}
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {/* The opponent's own face when Chess.com has one for them (players.py),
            their initial when it doesn't; the result keeps its colour on the pip. */}
        <Avatar
          name={game.opponent ?? '?'}
          uri={game.opponent_avatar ?? undefined}
          size={40}
        />
        <View style={styles.badge(game.outcome)}>
          <Text allowFontScaling={false} style={styles.badgeText(game.outcome)}>
            {letter}
          </Text>
        </View>
      </View>
      <View style={styles.gameMain}>
        <Text numberOfLines={lines} style={styles.player}>
          {game.opponent ?? 'Unknown opponent'}
          {game.opponent_rating != null && (
            <Text style={styles.rating}>{`  ${game.opponent_rating}`}</Text>
          )}
        </Text>
        <Text numberOfLines={lines} style={styles.details}>
          {details}
        </Text>
      </View>
      <View style={styles.trailing}>
        {slip ? (
          <SlipChip tone={slip.tone} label={slip.label} />
        ) : status === 'review' ? (
          <Text style={styles.reviewAction}>Review</Text>
        ) : status === 'reviewed' ? (
          <Text style={styles.reviewed}>
            {'✓'}
            {game.accuracy != null ? ` ${game.accuracy.toFixed(1)}` : ''}
          </Text>
        ) : (
          <Text style={styles.details}>Replay</Text>
        )}
      </View>
    </Pressable>
  );
}

const useStyles = createStyles((theme) => ({
  gameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xs,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  leading: { width: 40, height: 40 },
  // The result, on the avatar's corner: the row keeps one 40pt leading column,
  // so the separators still start where they did.
  badge: (outcome: string | null) => ({
    position: 'absolute' as const,
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      outcome === 'win' ? theme.colors.brand : theme.colors.surfaceMuted,
  }),
  badgeText: (outcome: string | null) => ({
    ...theme.typography.heading,
    fontSize: 11,
    color:
      outcome === 'win'
        ? theme.colors.onBrand
        : outcome === 'loss'
          ? theme.colors.dangerText
          : theme.colors.inkMuted,
  }),
  gameMain: { flex: 1, minWidth: 0, gap: 2 },
  player: {
    ...theme.typography.bold,
    fontSize: theme.typography.size.body,
    color: theme.colors.ink,
  },
  rating: {
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
    color: theme.colors.inkMuted,
  },
  details: {
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
    color: theme.colors.inkMuted,
  },
  trailing: { alignItems: 'flex-end', maxWidth: '45%' },
  reviewAction: {
    ...theme.typography.bold,
    fontSize: 13,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: theme.colors.brandText,
  },
  reviewed: {
    ...theme.typography.bold,
    fontSize: theme.typography.size.small,
    color: theme.colors.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  pressed: { backgroundColor: theme.colors.surfaceMuted },
  focused: { borderColor: theme.colors.focus },
}));
