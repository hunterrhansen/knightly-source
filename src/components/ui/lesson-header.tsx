import { Stack } from 'expo-router';
import { Platform } from 'react-native';
import { useTheme } from '../../theme/theme';
import { ActionIcon, type ActionIconName } from './action-icon';
import { IconButton } from './icon-button';
import type { LessonHeaderProps } from './lesson-header-types';
import { useNavigationHeaderOptions } from './navigation-header-options';
import { ScreenHeader } from './screen-header';

/** A full-screen lesson's header (review, practice): the native header on
 * Android (title with header buttons) and the matching ScreenHeader on the
 * web. */
export function LessonHeader({
  title,
  onClose,
  closeLabel = 'Exit review, progress is saved',
  onBack,
  onList,
  onAnalyse,
  hidden = false,
}: LessonHeaderProps) {
  const options = useNavigationHeaderOptions();
  if (hidden)
    return Platform.OS === 'web' ? null : (
      <Stack.Screen options={{ ...options, title, headerShown: false }} />
    );
  const start = onBack ?? onClose;
  const startIcon: ActionIconName = onBack ? 'back' : 'close';
  const startLabel = onBack ? 'Back' : closeLabel;
  const end = onList ?? onAnalyse;
  const endIcon: ActionIconName = onList ? 'list' : 'review';
  const endLabel = onList ? 'All moves' : 'Analyse';
  if (Platform.OS !== 'web')
    return (
      <Stack.Screen
        options={{
          ...options,
          title,
          headerLeft: start
            ? () => (
                <IconButton
                  icon={startIcon}
                  tone="brand"
                  accessibilityLabel={startLabel}
                  onPress={start}
                />
              )
            : undefined,
          headerRight: end
            ? () => (
                <IconButton
                  icon={endIcon}
                  tone="brand"
                  accessibilityLabel={endLabel}
                  onPress={end}
                />
              )
            : undefined,
        }}
      />
    );
  return (
    <ScreenHeader
      title={title}
      variant="bar"
      width="full"
      startAction={
        start
          ? {
              label: startLabel,
              onPress: start,
              content: <HeaderIconContent icon={startIcon} />,
            }
          : undefined
      }
      endAction={
        end
          ? {
              label: endLabel,
              onPress: end,
              content: <HeaderIconContent icon={endIcon} />,
            }
          : undefined
      }
    />
  );
}

function HeaderIconContent({ icon }: { icon: ActionIconName }) {
  const { theme } = useTheme();
  return <ActionIcon name={icon} color={theme.colors.brandText} />;
}
