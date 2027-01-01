import { useState } from 'react';
import {
  Pressable,
  type StyleProp,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { pressHaptic } from '../../lib/haptics';
import { bevel, focusRing, ownFocusRing } from '../../theme/bevel';
import { createStyles, useTheme } from '../../theme/theme';
import { ActionIcon, type ActionIconName } from './action-icon';
import { pressShade, usePressSink } from './press-sink';
import { useShortcut } from './use-shortcut';

export type ButtonVariant = 'primary' | 'gold' | 'secondary' | 'text' | 'ghost';

/**
 * The app's one button. Every labelled action uses it, so they all share the
 * same press: a soft haptic on touch-down as the face sinks a point and darkens.
 * Primary and secondary have a soft bevel; text has no fill, for quiet
 * alternatives such as "Not now" or "See details";
 * ghost is the same in quiet ink, for a bar's side actions beside its primary.
 * Gold is a primary for the one urgent moment: saving a streak at risk.
 */
export function Button({
  children,
  onPress,
  disabled = false,
  textScale = 1,
  variant = 'primary',
  icon,
  iconPlacement = 'start',
  accessibilityLabel,
  style,
  paint,
  shortcut,
}: {
  children: string;
  onPress: () => void;
  disabled?: boolean;
  textScale?: number;
  /** One primary action per group; alternatives are secondary or text. */
  variant?: ButtonVariant;
  icon?: ActionIconName;
  /** `top` stacks the icon over a smaller label, for a row of bar actions;
   * `end` trails the label, for an arrow that moves on ("Continue →"). */
  iconPlacement?: 'start' | 'top' | 'end';
  /** When the short visible label needs more words to be clear when spoken. */
  accessibilityLabel?: string;
  /** Sizes and places the button (flex, width, margins) from outside. */
  style?: StyleProp<ViewStyle>;
  /** A secondary button's own colours: a stone button on the watch's wall. */
  paint?: Readonly<{ fill: string; ledge: string; edge: string; ink: string }>;
  /** Its web keyboard shortcut, as `aria-keyshortcuts` names it ("B"). */
  shortcut?: string;
}) {
  const styles = useStyles();
  const keys = useShortcut(children, shortcut);
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);
  const text = variant === 'text' || variant === 'ghost';
  const stacked = !!icon && iconPlacement === 'top';
  const sink = usePressSink();
  const ink =
    variant === 'primary'
      ? theme.onPrimary
      : variant === 'gold'
        ? theme.colors.onGold
        : variant === 'text'
          ? theme.colors.brandText
          : variant === 'ghost'
            ? theme.colors.inkMuted
            : (paint?.ink ?? theme.colors.ink);
  return (
    <Pressable
      ref={keys.ref}
      {...keys.props}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => {
        pressHaptic();
        sink.onPressIn();
      }}
      onPressOut={sink.onPressOut}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[ownFocusRing, disabled && styles.disabled, style]}
    >
      <Animated.View
        style={[
          styles.face(variant),
          paint &&
            bevel({
              top: paint.fill,
              bottom: paint.fill,
              light: 'rgba(255, 255, 255, 0.25)',
              dark: paint.ledge,
            }),
          stacked && styles.stackedFace,
          focused && styles.focused,
          sink.style,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            text ? pressShade.flat : pressShade.raised,
            styles.shade,
            sink.shade,
          ]}
        />
        <View style={[styles.content, stacked && styles.stackedContent]}>
          {icon && iconPlacement !== 'end' && (
            <ActionIcon name={icon} color={ink} plain={!text} />
          )}
          <Text
            style={[
              styles.label(
                variant,
                textScale * (stacked ? 0.875 : 1),
                stacked || !!paint,
              ),
              { color: ink },
            ]}
          >
            {children}
          </Text>
          {icon && iconPlacement === 'end' && (
            <ActionIcon name={icon} color={ink} plain={!text} />
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

const useStyles = createStyles((theme) => ({
  face: (variant: ButtonVariant) => {
    const text = variant === 'text' || variant === 'ghost';
    return {
      flexGrow: 1,
      minHeight: text ? theme.layout.minControl : theme.layout.buttonMin,
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: text ? theme.spacing.md : theme.spacing.lg,
      borderRadius: theme.radius.control,
      alignItems: 'center',
      justifyContent: 'center',
      ...(text ? null : bevel(theme.bevels[variant])),
    };
  },
  shade: { borderRadius: theme.radius.control },
  stackedFace: {
    minHeight: 56,
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  stackedContent: { flexDirection: 'column', gap: 2 },
  focused: focusRing(theme.colors.focus),
  disabled: { opacity: 0.5 },
  // Primary and gold labels are larger: white on the green needs the size.
  label: (variant: ButtonVariant, scale: number, plain: boolean) => ({
    // Small stacked labels read better in the text font.
    ...(plain || variant === 'text' || variant === 'ghost'
      ? theme.typography.bold
      : theme.typography.heading),
    fontSize:
      (!plain && (variant === 'primary' || variant === 'gold')
        ? theme.typography.size.button
        : theme.typography.size.body) * scale,
    textAlign: 'center',
    ...(variant === 'primary' && {
      textShadowColor: 'rgba(0, 0, 0, 0.25)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 0,
    }),
  }),
}));
