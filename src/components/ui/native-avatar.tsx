import {
  Button,
  Host,
  RoundedRectangle,
  Text,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  accessibilityLabel,
  buttonStyle,
  contentShape,
  font,
  foregroundStyle,
  frame,
  shapes,
} from '@expo/ui/swift-ui/modifiers';
import { useTheme } from '../../theme/theme';
/** Decorative SwiftUI counterpart of Avatar (a shaded brand tile), for native forms and toolbar content. */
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
/** Host owns toolbar sizing; SwiftUI owns the accessible button and press feedback. */
export function NativeAvatarButton({
  name,
  label,
  onPress,
}: {
  name: string;
  label: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Host matchContents colorScheme="dark" seedColor={theme.colors.brandText}>
      <Button
        onPress={onPress}
        modifiers={[buttonStyle('plain'), accessibilityLabel(label)]}
      >
        <ZStack
          modifiers={[
            frame({ width: 44, height: 44 }),
            contentShape(shapes.rectangle()),
          ]}
        >
          <NativeAvatar name={name} />
        </ZStack>
      </Button>
    </Host>
  );
}
