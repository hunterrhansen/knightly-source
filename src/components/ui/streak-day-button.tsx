import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { bevel, focusRing, ownFocusRing } from '../../theme/bevel';
import { tablet } from '../../theme/tablet';
import { createStyles } from '../../theme/theme';
import { moonPhaseForNight } from '../kit/art/moon-phase-art';
import { MoonPhase } from './moon-phase';
import type { StreakDayState } from './streak-calendar-model';

const MARK = tablet ? 28 : 22;
/** The day's height, for the calendar's rows. */
export const DAY_BUTTON = tablet ? 72 : 56;

/** A day to choose: its date over the same marks the streak uses. The chosen
 * one is raised, and today's date is green. */
export function StreakDayButton({
  label,
  accessibilityLabel,
  state,
  night,
  isToday,
  selected,
  faded,
  disabled,
  hidden,
  atRisk,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  state: StreakDayState;
  /** A done day's night in its streak; unknown shows the full moon. */
  night?: number;
  isToday: boolean;
  selected: boolean;
  /** A neighbouring month's day. */
  faded: boolean;
  /** Too far ahead to have anything planned. */
  disabled: boolean;
  /** In a week that is folded away. */
  hidden: boolean;
  atRisk: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      aria-selected={selected}
      disabled={disabled}
      focusable={!hidden && !disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.day,
        pressed && styles.pressed,
        selected && styles.selected,
        focused && styles.focused,
        faded && !selected && styles.faded,
      ]}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        style={[
          styles.number,
          (disabled || state === 'upcoming') && !selected && styles.quiet,
          isToday && styles.today,
        ]}
      >
        {label}
      </Text>
      <View style={styles.mark}>
        {state === 'done' ? (
          <MoonPhase size={MARK} day={moonPhaseForNight(night)} />
        ) : state === 'frozen' || state === 'today' ? (
          <View
            style={[
              styles.ring,
              state === 'frozen' && styles.frozen,
              state === 'today' && atRisk && styles.risk,
            ]}
          />
        ) : state === 'missed' ? (
          <View style={styles.missed} />
        ) : (
          state === 'upcoming' && !disabled && <View style={styles.upcoming} />
        )}
      </View>
    </Pressable>
  );
}

const useStyles = createStyles((theme) => ({
  day: {
    ...ownFocusRing,
    flex: 1,
    maxWidth: tablet ? 64 : 44,
    height: DAY_BUTTON,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  pressed: { backgroundColor: theme.colors.surfaceMuted },
  selected: bevel(theme.bevels.secondary),
  // Inside the edge: the folded week clips what is outside it.
  focused: { ...focusRing(theme.colors.focus), outlineOffset: -2 },
  faded: { opacity: 0.45 },
  number: {
    ...theme.typography.bold,
    fontSize: tablet ? 20 : 17,
    lineHeight: tablet ? 24 : 21,
    color: theme.colors.ink,
  },
  quiet: { color: theme.colors.inkMuted },
  today: { color: theme.colors.brandText },
  mark: { height: MARK, alignItems: 'center', justifyContent: 'center' },
  ring: {
    width: MARK - 5,
    height: MARK - 5,
    borderRadius: MARK,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: theme.colors.inkMuted,
  },
  frozen: { borderColor: theme.colors.sky },
  risk: { borderColor: theme.colors.goldLedge },
  missed: {
    width: 10,
    height: 2,
    borderRadius: 1,
    backgroundColor: theme.colors.inkMuted,
  },
  upcoming: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.inkMuted,
  },
}));
