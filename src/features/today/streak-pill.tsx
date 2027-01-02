import { Pressable, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import type { DailyReview } from '../../lib/api/today-contract';
import { createStyles } from '../../theme/theme';
import { MoonPhase, moonPhaseForNight, usePressSink } from '../../ui';

const freezeCount = (count: number) =>
  `${count || 'no'} ${count === 1 ? 'freeze' : 'freezes'}`;

/** The pill's accessible name: the streak, whether today counts, and freezes. */
const streakLabel = (streak: DailyReview['streak']) =>
  `${streak.count}-night streak${streak.safe_today ? ', safe today' : ''}, ${freezeCount(streak.freezes)}`;

/** The streak count beside its night's moon phase: dashed while today doesn't
 * count yet. Opens the streak popover. `plain` leaves its shape to the glass of
 * the native header, where the count is quiet until today counts. */
export function StreakPill({
  streak,
  plain = false,
  onPress,
}: {
  streak: DailyReview['streak'];
  plain?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const sink = usePressSink();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={streakLabel(streak)}
      accessibilityHint="Shows your week, best streak and freezes"
      onPress={onPress}
      onPressIn={sink.onPressIn}
      onPressOut={sink.onPressOut}
      hitSlop={4}
    >
      <Animated.View
        style={[
          styles.row,
          !plain && styles.pill,
          !plain && !streak.safe_today && styles.open,
          sink.style,
        ]}
      >
        <MoonPhase size={24} day={moonPhaseForNight(streak.count)} />
        <Text
          style={[styles.count, plain && !streak.safe_today && styles.pending]}
        >
          {streak.count}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const useStyles = createStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
  },
  pill: {
    borderRadius: theme.radius.control,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.surface,
  },
  open: { borderStyle: 'dashed', borderColor: theme.colors.goldLedge },
  count: {
    color: theme.colors.goldText,
    ...theme.typography.heading,
    fontSize: 18,
  },
  pending: { color: theme.colors.ink },
}));
