import { Stack } from 'expo-router';
import type { LessonHeaderProps } from './lesson-header-types';
import { useNavigationHeaderOptions } from './navigation-header-options';

/** The native navigation bar: the title with system toolbar buttons. */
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
    return <Stack.Screen options={{ ...options, title, headerShown: false }} />;
  return (
    <>
      <Stack.Screen options={{ ...options, title }} />
      {(onBack || onClose) && (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button
            icon={onBack ? 'chevron.left' : 'xmark'}
            accessibilityLabel={onBack ? 'Back' : closeLabel}
            onPress={onBack ?? onClose}
          />
        </Stack.Toolbar>
      )}
      {(onList || onAnalyse) && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon={onList ? 'list.bullet' : 'magnifyingglass'}
            accessibilityLabel={onList ? 'All moves' : 'Analyse'}
            onPress={onList ?? onAnalyse}
          />
        </Stack.Toolbar>
      )}
    </>
  );
}
