import { Pressable, Text, View } from 'react-native';
import { createStyles, useTheme } from '../../theme/theme';
import { ActionIcon } from '../../ui';
import { sourceNames } from './badge-copy';

type Props = { kind: keyof typeof sourceNames };

/** Whether a puzzle is from your games or from Lichess, in words and an icon.
 * With `onPress` it is a button that explains itself. */
export function SourceMark({
  kind,
  expanded,
  onPress,
}: Props & { expanded?: boolean; onPress?: () => void }) {
  const styles = useStyles();
  const { theme } = useTheme();
  const own = kind === 'game';
  const mark = (
    <View style={styles.row}>
      <View style={[styles.icon, own && styles.own]}>
        <ActionIcon
          name={own ? 'person' : 'puzzle'}
          color={theme.colors.surface}
          size={14}
        />
      </View>
      <Text style={[styles.text, own && styles.ownText]}>
        {sourceNames[kind]}
      </Text>
    </View>
  );
  if (!onPress) return mark;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={own ? 'From your game' : 'From Lichess'}
      accessibilityHint="Explains where this puzzle comes from"
      accessibilityState={{ expanded }}
      hitSlop={6}
      onPress={onPress}
    >
      {mark}
    </Pressable>
  );
}

const useStyles = createStyles((theme) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  icon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.inkMuted,
  },
  own: { backgroundColor: theme.colors.brand },
  text: {
    color: theme.colors.inkMuted,
    fontFamily: theme.typography.bold,
    fontSize: theme.typography.size.small,
  },
  ownText: { color: theme.colors.brandText },
}));
