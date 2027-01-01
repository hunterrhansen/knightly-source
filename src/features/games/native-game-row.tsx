import {
  Button,
  Circle,
  HStack,
  Image,
  RNHostView,
  Spacer,
  Text,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  accessibilityHint,
  accessibilityLabel,
  alignmentGuide,
  background,
  font,
  foregroundStyle,
  frame,
  layoutPriority,
  lineLimit,
  listRowBackground,
  listRowSeparatorTint,
  offset,
  onAppear,
  padding,
  shapes,
} from '@expo/ui/swift-ui/modifiers';
import { memo } from 'react';
import { useWindowDimensions, View } from 'react-native';
import type { GameSummary } from '../../lib/api/import-contract';
import { useTheme } from '../../theme/theme';
import { Avatar } from '../../ui';
import { NativeAvatar } from '../../ui/native-settings';
import { gameRowText } from './games-presentation';

const small = { size: 14, textStyle: 'footnote' } as const;

/** One game as a row of the SwiftUI List. Kept still (memo) while its game and
 * callbacks are, so older games arriving don't redraw the rows above them. */
export const NativeGameRow = memo(function NativeGameRow({
  game,
  onOpen,
  onShown,
}: {
  game: GameSummary;
  onOpen: (id: number) => void;
  onShown: (id: number) => void;
}) {
  const { theme } = useTheme();
  const { colors } = theme;
  const stacked = useWindowDimensions().fontScale >= 1.4;
  const text = gameRowText(game);
  const quiet = [
    font({ ...small, weight: 'medium' }),
    foregroundStyle(colors.inkMuted),
  ];
  const fills = {
    watch: `${colors.sky}29`,
    held: `${colors.brand}29`,
    stopped: `${colors.gold}29`,
    clean: colors.surfaceMuted,
    pending: null,
  };
  const inks = {
    watch: colors.ink,
    held: colors.ink,
    stopped: colors.goldText,
    clean: colors.inkMuted,
    pending: colors.inkMuted,
  };
  const fill = text.slip && fills[text.slip.tone];
  const status = text.slip ? (
    <Text
      modifiers={[
        font({ size: 12, textStyle: 'caption', weight: 'bold' }),
        foregroundStyle(inks[text.slip.tone]),
        lineLimit(stacked ? 3 : 1),
        ...(fill
          ? [
              padding({ horizontal: 8, vertical: 4 }),
              background(fill, shapes.roundedRectangle({ cornerRadius: 10 })),
            ]
          : []),
      ]}
    >
      {text.slip.label}
    </Text>
  ) : text.status === 'review' ? (
    <Text
      modifiers={[
        font({ ...small, weight: 'bold' }),
        foregroundStyle(colors.brandText),
      ]}
    >
      Review
    </Text>
  ) : (
    <Text modifiers={quiet}>
      {text.status === 'reviewed'
        ? `✓${game.accuracy != null ? ` ${game.accuracy.toFixed(1)}` : ''}`
        : 'Replay'}
    </Text>
  );
  return (
    <Button
      onPress={() => onOpen(game.id)}
      modifiers={[
        listRowBackground(colors.page),
        listRowSeparatorTint(colors.line),
        accessibilityLabel(text.label),
        accessibilityHint(text.hint),
        onAppear(() => onShown(game.id)),
      ]}
    >
      <HStack
        spacing={12}
        // Past the avatar, as in Contacts.
        modifiers={[alignmentGuide('listRowSeparatorLeading', 40 + 12)]}
      >
        <ZStack
          alignment="bottomTrailing"
          modifiers={[
            frame({ width: 40, height: 40 }),
            accessibilityHidden(true),
          ]}
        >
          {/* SwiftUI's Image here reads remote pictures on the main thread, so a
              player's own picture is the app's Avatar; the rest stay native. */}
          {game.opponent_avatar ? (
            <RNHostView matchContents>
              <View pointerEvents="none" style={{ width: 40, height: 40 }}>
                <Avatar
                  name={text.opponent}
                  uri={game.opponent_avatar}
                  size={40}
                />
              </View>
            </RNHostView>
          ) : (
            <NativeAvatar name={game.opponent ?? '?'} size={40} />
          )}
          <ZStack
            modifiers={[
              frame({ width: 20, height: 20 }),
              offset({ x: 3, y: 3 }),
            ]}
          >
            <Circle modifiers={[foregroundStyle(colors.page)]} />
            <Circle
              modifiers={[
                frame({ width: 16, height: 16 }),
                foregroundStyle(
                  game.outcome === 'win' ? colors.brand : colors.surfaceMuted,
                ),
              ]}
            />
            <Text
              modifiers={[
                font({ size: 11, weight: 'heavy' }),
                foregroundStyle(
                  game.outcome === 'win'
                    ? colors.onBrand
                    : game.outcome === 'loss'
                      ? colors.dangerText
                      : colors.inkMuted,
                ),
              ]}
            >
              {text.letter}
            </Text>
          </ZStack>
        </ZStack>
        <VStack alignment="leading" spacing={2}>
          <HStack spacing={6}>
            <Text
              modifiers={[
                font({ size: 17, textStyle: 'body', weight: 'semibold' }),
                foregroundStyle(colors.ink),
                lineLimit(stacked ? 3 : 1),
              ]}
            >
              {text.opponent}
            </Text>
            {game.opponent_rating != null && (
              <Text modifiers={[...quiet, lineLimit(1), layoutPriority(1)]}>
                {String(game.opponent_rating)}
              </Text>
            )}
          </HStack>
          <Text modifiers={[...quiet, lineLimit(stacked ? 3 : 1)]}>
            {text.details}
          </Text>
          {stacked && status}
        </VStack>
        <Spacer />
        {!stacked && status}
        <Image
          systemName="chevron.right"
          size={12}
          modifiers={[
            foregroundStyle(colors.inkMuted),
            accessibilityHidden(true),
          ]}
        />
      </HStack>
    </Button>
  );
});
