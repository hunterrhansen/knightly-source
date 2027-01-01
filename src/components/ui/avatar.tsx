import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { bevel, focusRing } from '../../theme/bevel';
import { createStyles } from '../../theme/theme';

/** RNR-inspired fallback: the initial on a bevelled brand tile; its containing control supplies the accessible name.
 * With `uri` the player's own picture covers the tile, which stays behind it while it
 * loads and returns if it never does. */
export function Avatar({
  name,
  size = 36,
  focused = false,
  pressed = false,
  uri,
}: {
  name: string;
  size?: number;
  focused?: boolean;
  pressed?: boolean;
  /** A player's picture (Chess.com's avatar); the initial shows without one. */
  uri?: string;
}) {
  const [failed, setFailed] = useState(false);
  const styles = useStyles();
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          // A small avatar keeps its square look.
          borderRadius: Math.min(8, size / 4),
        },
        focused && styles.focused,
        pressed && styles.pressed,
      ]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Text style={[styles.initial, { fontSize: Math.round(size * 0.5) }]}>
        {name.trim().slice(0, 1).toUpperCase() || '?'}
      </Text>
      {uri && !failed && (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      )}
    </View>
  );
}
const useStyles = createStyles((theme) => ({
  avatar: {
    width: 36,
    height: 36,
    flexShrink: 0,
    ...bevel(theme.bevels.primary),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  focused: focusRing(theme.colors.focus),
  pressed: { opacity: 0.7 },
  initial: {
    ...theme.typography.heading,
    fontSize: 20,
    color: theme.onPrimary,
  },
}));
