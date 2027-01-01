import { StyleSheet } from 'react-native';
import {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { tokens } from '../../theme/tokens';
import { useSystemReducedMotion } from '../../theme/use-reduced-motion';

/**
 * The press for raised and icon controls: on touch-down the face sinks a
 * point and darkens, and on release it eases back with no bounce. Spread the
 * handlers onto the Pressable and `style` onto an Animated.View face inside
 * it; layout (flex, size, margins) stays on the Pressable so the transform
 * never moves neighbours. `shade` goes on an overlay (`pressShade`) between
 * the face and its label. Under reduced motion the face only darkens.
 */
export function usePressSink() {
  const reduced = useSystemReducedMotion();
  // 0 at rest, 1 fully pressed.
  const pressed = useSharedValue(0);
  const style = useAnimatedStyle(
    () => ({ transform: [{ translateY: reduced ? 0 : pressed.get() }] }),
    [pressed, reduced],
  );
  const shade = useAnimatedStyle(() => ({ opacity: pressed.get() }), [pressed]);
  return {
    onPressIn: () =>
      pressed.set(withTiming(1, { duration: tokens.motion.press })),
    onPressOut: () =>
      pressed.set(withTiming(0, { duration: tokens.motion.release })),
    style,
    shade,
  };
}

/** The pressed overlay: dark over a raised face, light over a flat one. */
export const pressShade = StyleSheet.create({
  raised: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.16)',
  },
  flat: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
});
