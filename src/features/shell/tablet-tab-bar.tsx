import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createStyles } from '../../theme/theme';
import { KnightlyGlyph, type KnightlyGlyphName } from '../../ui';

const glyphs: Record<string, KnightlyGlyphName> = {
  '(today)': 'today',
  games: 'games',
  progress: 'progress',
};

/** The iPad's tab bar. iPadOS draws its own as a small text pill at the top of
 * the screen, without the icons, so the iPad gets the phone's bar instead. */
export function TabletTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: Math.max(8, insets.bottom) }]}
    >
      {state.routes.map((route, index) => {
        const selected = index === state.index;
        const label = descriptors[route.key]?.options.title ?? route.name;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => {
              // A tab's own stack listens for this to return to its first screen.
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!selected && !event.defaultPrevented)
                navigation.navigate(route.name, route.params);
            }}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <View style={[styles.marker, selected && styles.selectedMarker]} />
            <KnightlyGlyph name={glyphs[route.name] ?? 'today'} size={36} />
            <Text
              maxFontSizeMultiplier={1.5}
              style={[styles.label, selected && styles.selectedLabel]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  bar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: theme.spacing.xl,
    borderTopWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.surface,
  },
  tab: {
    width: 180,
    alignItems: 'center',
    gap: 2,
    paddingBottom: 4,
  },
  pressed: { opacity: 0.7 },
  marker: {
    width: 64,
    height: 4,
    marginBottom: 6,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
  },
  selectedMarker: { backgroundColor: theme.colors.brand },
  label: {
    ...theme.typography.bold,
    fontSize: 15,
    color: theme.colors.inkMuted,
  },
  selectedLabel: { color: theme.colors.ink },
}));
