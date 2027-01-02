import type { PropsWithChildren } from 'react';
import { Platform, Text } from 'react-native';
import { createStyles, useTheme } from '../../theme/theme';
import { ActionIcon } from './action-icon';
import { Button } from './button';

import { Card } from './card';
import { NavigationHeader } from './navigation-header';
import { PageEntrance } from './page-entrance';
import { Screen } from './screen';
import { ScreenContent } from './screen-content';
import { ScreenHeader } from './screen-header';

/** App page composition; the shell owns insets unless this is a standalone route. */
export function Page({
  title,
  children,
  safeArea = false,
  avoidKeyboard = false,
  fill = false,
  width,
  onBack,
}: PropsWithChildren<{
  title: string;
  /** The content's width limit; reading unless a layout has two columns. */
  width?: 'reading' | 'wide';
  safeArea?: boolean;
  avoidKeyboard?: boolean;
  /** One screen: the last block takes the height left, and the page scrolls
   * only when its content cannot fit. */
  fill?: boolean;
  /** A pushed page's back action on web; native stacks draw their own. */
  onBack?: () => void;
}>) {
  const styles = useStyles();
  const { theme } = useTheme();
  return (
    <Screen
      fill={fill}
      safeAreaEdges={
        safeArea ? (Platform.OS === 'web' ? ['top', 'bottom'] : ['bottom']) : []
      }
      avoidKeyboard={avoidKeyboard}
      scrollViewProps={{
        contentInsetAdjustmentBehavior:
          // Automatic skips the insets of a page that cannot scroll.
          Platform.OS === 'web' ? 'never' : fill ? 'always' : 'automatic',
        keyboardDismissMode: 'interactive',
        alwaysBounceVertical: !fill,
      }}
    >
      {Platform.OS === 'web' ? (
        <ScreenHeader
          title={title}
          titleMode="flex"
          width={width}
          startAction={
            onBack && {
              label: 'Back',
              onPress: onBack,
              content: (
                <ActionIcon name="back" color={theme.colors.brandText} />
              ),
            }
          }
        />
      ) : (
        <NavigationHeader title={title} />
      )}
      <ScreenContent width={width} fill={fill} style={styles.content}>
        <PageEntrance fill={fill}>{children}</PageEntrance>
      </ScreenContent>
    </Screen>
  );
}
export function Body({ children }: PropsWithChildren) {
  const styles = useStyles();
  return <Text style={styles.body}>{children}</Text>;
}
export function Notice({
  title,
  message,
  action,
  onAction,
}: {
  title: string;
  message?: string;
  action?: string;
  onAction?: () => void;
}) {
  const styles = useStyles();
  return (
    <Card
      title={title}
      description={message}
      titleStyle={styles.heading}
      footer={
        action && onAction ? (
          <Button onPress={onAction}>{action}</Button>
        ) : undefined
      }
    />
  );
}
export const useFoundationStyles = createStyles((theme) => ({
  secondary: {
    paddingVertical: theme.spacing.md,
    gap: theme.spacing.sm,
    borderTopWidth: 1,
    borderColor: theme.colors.line,
  },
  label: {
    ...theme.typography.bold,
    fontSize: theme.typography.size.body,
    color: theme.colors.ink,
  },
  quiet: {
    color: theme.colors.inkMuted,
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
  },
  link: {
    color: theme.colors.brandText,
    ...theme.typography.bold,
    minHeight: 44,
    paddingVertical: 12,
  },
}));
const useStyles = createStyles((theme) => ({
  content: { gap: theme.spacing.lg },
  heading: {
    ...theme.typography.heading,
    fontSize: theme.typography.size.body,
    color: theme.colors.ink,
  },
  body: {
    ...theme.typography.body,
    fontSize: theme.typography.size.body,
    color: theme.colors.ink,
  },
}));
