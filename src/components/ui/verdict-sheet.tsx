import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { columnMax, tablet } from '../../theme/tablet';
import { createStyles, useTheme } from '../../theme/theme';
import { useTextBlock } from '../../theme/use-text-block';
import { ActionIcon } from './action-icon';
import { Button } from './button';
import { PopIn } from './celebration-motion';
import { Shine, Sparkles } from './reward-effects';

const CHIP_DELAY = 80;
const CHIP_SHINE = CHIP_DELAY + 250;

const praise = [
  'Great find!',
  'That’s it!',
  'Well played!',
  'Excellent!',
  'Nicely done!',
  'Spot on!',
];
/** Rotating praise for a clean answer; the same seed always gives the same
 * words, so a re-render never changes them. */
export const praiseFor = (seed: string) =>
  praise[
    [...seed].reduce((sum, c) => sum + c.charCodeAt(0), 0) % praise.length
  ] ?? 'Great find!';

/** A lesson answer's verdict, pinned under the board: a neutral
 * panel whose badge and title are green when right and red when not, with the
 * step's two actions. */
export function VerdictSheet({
  tone,
  badge = true,
  title,
  evalText,
  body,
  secondary,
  primary,
  fill = false,
  children,
  points,
}: {
  tone: 'right' | 'wrong';
  /** ✓ or ✕ before the title; off for a neutral verdict (a shown solution). */
  badge?: boolean;
  title: string;
  evalText?: string;
  body?: string;
  secondary?: { label: string; onPress: () => void; shortcut?: string };
  primary: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    /** Moves on (Continue), so a forward arrow trails the label. */
    advances?: boolean;
    shortcut?: string;
  };
  /** Fills its slot with square corners (under an edge-to-edge board). */
  fill?: boolean;
  /** Extra content above the actions, such as a solution's ‹ › steps. */
  children?: ReactNode;
  /** The answer's points, as gold chips beside the title. */
  points?: { base: number; bonus: number };
}) {
  const styles = useStyles();
  const wrong = tone === 'wrong';
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const text = useTextBlock();
  // One height for every verdict, so the sheet never grows or shrinks
  // between answers: room for the title, two body lines, the ‹ › steps and
  // the actions. Longer content (Why?'s move list) may still extend it.
  const gap = theme.spacing.sm;
  const reserve =
    Math.max(28, text.lineHeight(24)) +
    (tablet
      ? text.height(16, 1) + theme.layout.buttonMin + 2 * gap
      : text.height(16, 2) + 2 * theme.layout.minControl + 3 * gap);
  // The actions sit where the screen's bottom bar keeps its primary
  // button, however tall the sheet, as Duolingo keeps CONTINUE.
  const actions = (
    <View style={[styles.actions, styles.actionsFill]}>
      {secondary && (
        <View style={styles.secondary}>
          <Button
            variant="secondary"
            onPress={secondary.onPress}
            shortcut={secondary.shortcut}
          >
            {secondary.label}
          </Button>
        </View>
      )}
      <View style={styles.primary}>
        <Button
          disabled={primary.disabled}
          onPress={primary.onPress}
          shortcut={primary.shortcut}
          icon={primary.advances ? 'forward' : undefined}
          iconPlacement="end"
        >
          {primary.label}
        </Button>
      </View>
    </View>
  );
  // Edge to edge and down through the home indicator; the content stays
  // inside the safe area and reading width.
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.sheet,
        fill && styles.filled,
        {
          paddingLeft: insets.left + 16,
          paddingRight: insets.right + 16,
          paddingBottom: insets.bottom + 8,
        },
      ]}
    >
      <View
        style={[styles.inner, fill ? styles.innerFill : { minHeight: reserve }]}
      >
        <View style={styles.header}>
          {badge && (
            <View
              style={[
                styles.badge,
                wrong ? styles.wrongBadge : styles.rightBadge,
              ]}
            >
              <ActionIcon
                name={wrong ? 'close' : 'check'}
                color={theme.colors.surface}
                size={18}
              />
            </View>
          )}
          <Text
            accessibilityRole="header"
            style={[
              styles.title,
              wrong ? styles.wrongTitle : styles.rightTitle,
            ]}
          >
            {title}
          </Text>
          {!!evalText && <Text style={styles.eval}>{evalText}</Text>}
          {/* The chips pop in with sparkles and a shine on the answer's
              own success haptic and sound. */}
          {!!points?.base && (
            <PopIn delay={CHIP_DELAY}>
              <View style={styles.chip}>
                <Text style={styles.points}>{`+${points.base}`}</Text>
                <Shine fire={1} delay={CHIP_SHINE} />
              </View>
              <Sparkles fire={1} delay={CHIP_DELAY} color={theme.colors.gold} />
            </PopIn>
          )}
          {!!points?.bonus && (
            <PopIn delay={CHIP_DELAY + 120}>
              <View style={styles.chip}>
                <Text style={styles.bonus}>{`+${points.bonus} bonus`}</Text>
                <Shine fire={1} delay={CHIP_SHINE + 120} />
              </View>
            </PopIn>
          )}
        </View>
        {!!body && <Text style={styles.body}>{body}</Text>}
        {tablet ? (
          // Side by side, so the sheet is short enough to clear a board that
          // is as wide as the screen.
          <View style={styles.row}>
            <View style={styles.beside}>{children}</View>
            <View style={styles.besideActions}>{actions}</View>
          </View>
        ) : (
          <>
            {children}
            {actions}
          </>
        )}
      </View>
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  sheet: {
    backgroundColor: theme.colors.raised,
    boxShadow:
      'inset 0px 1px 0px rgba(255, 255, 255, 0.09), 0px -4px 12px rgba(0, 0, 0, 0.25)',
    paddingTop: theme.spacing.sm + 6,
    borderTopLeftRadius: theme.radius.panel,
    borderTopRightRadius: theme.radius.panel,
  },
  inner: {
    gap: theme.spacing.sm,
    width: '100%',
    maxWidth: columnMax(640),
    alignSelf: 'center',
  },
  // Fills its host at least, and never shrinks below its content: a host
  // anchored to the bottom then lets taller content (large text, a long
  // line) grow up over the board instead of pushing the actions off screen.
  filled: {
    flexGrow: 1,
    flexShrink: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  chip: {
    overflow: 'hidden',
    borderRadius: 6,
    backgroundColor: theme.colors.sunken,
  },
  points: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    color: theme.colors.goldText,
    ...theme.typography.heading,
    fontSize: 16,
  },
  bonus: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    color: theme.colors.flame,
    ...theme.typography.bold,
    fontSize: 13,
  },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightBadge: { backgroundColor: theme.colors.brandText },
  wrongBadge: { backgroundColor: theme.colors.dangerText },
  title: {
    flex: 1,
    ...theme.typography.heading,
    fontSize: 24,
  },
  rightTitle: { color: theme.colors.brandText },
  wrongTitle: { color: theme.colors.dangerText },
  eval: {
    overflow: 'hidden',
    borderRadius: 6,
    backgroundColor: theme.colors.sunken,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    color: theme.colors.ink,
    ...theme.typography.bold,
    fontSize: theme.typography.size.small,
    fontVariant: ['tabular-nums'],
  },
  body: {
    color: theme.colors.ink,
    ...theme.typography.body,
    fontSize: theme.typography.size.body,
    lineHeight: 22,
  },
  row: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: theme.spacing.md,
  },
  beside: { flex: 1, minWidth: 0 },
  besideActions: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', gap: theme.spacing.sm },
  // Grows to fill the sheet but never below its content. `flex: 1` would set
  // a zero basis: native layout (Yoga) then sizes the sheet without its
  // content, so it never grows up over the board and the actions clip.
  innerFill: { flexGrow: 1 },
  actionsFill: { marginTop: 'auto' },
  secondary: { flex: 1 },
  primary: { flex: 1.4 },
}));
