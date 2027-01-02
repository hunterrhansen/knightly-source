import { RoundedRectangle, Text, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  font,
  foregroundStyle,
  frame,
} from '@expo/ui/swift-ui/modifiers';
import { useTheme } from '../../theme/theme';
/** Decorative SwiftUI counterpart of Avatar (a shaded brand tile), for native forms and lists. */
export function NativeAvatar({
  name,
  size = 36,
}: {
  name: string;
  size?: number;
}) {
  const { theme } = useTheme();
  return (
    <ZStack
      modifiers={[
        frame({ width: size, height: size }),
        accessibilityHidden(true),
      ]}
    >
      <RoundedRectangle
        cornerRadius={theme.radius.inset}
        modifiers={[
          foregroundStyle({
            type: 'linearGradient',
            colors: [theme.bevels.primary.top, theme.bevels.primary.bottom],
            startPoint: { x: 0.5, y: 0 },
            endPoint: { x: 0.5, y: 1 },
          }),
        ]}
      />
      <Text
        modifiers={[
          font({ family: 'Figtree-ExtraBold', size: 20 }),
          foregroundStyle(theme.onPrimary),
        ]}
      >
        {name.trim().slice(0, 1).toUpperCase() || '?'}
      </Text>
    </ZStack>
  );
}
