import type { PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { createStyles } from '../../theme/theme';
import { LessonHeader, Screen, ScreenContent } from '../../ui';

/** A scrolling openings page under the same header as the lesson. */
export function OpeningPage({
  title,
  onBack,
  children,
}: PropsWithChildren<{ title: string; onBack: () => void }>) {
  const styles = useStyles();
  return (
    <Screen
      safeAreaEdges={Platform.OS === 'web' ? ['top', 'bottom'] : ['bottom']}
    >
      <LessonHeader title={title} onBack={onBack} />
      <ScreenContent style={styles.content}>{children}</ScreenContent>
    </Screen>
  );
}

const useStyles = createStyles((theme) => ({
  content: { gap: theme.spacing.md },
}));
