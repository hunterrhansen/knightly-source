import { useLocalSearchParams } from 'expo-router';
import { PracticeScreen } from '../features/practice/practice-screen';
import { puzzleChoice } from '../lib/puzzle-settings';
export default function Screen() {
  const { mode, theme } = useLocalSearchParams<{
    mode?: string;
    theme?: string;
  }>();
  return (
    <PracticeScreen
      extra={mode === 'extra'}
      theme={mode === 'extra' ? puzzleChoice(theme)?.value : undefined}
      challenge={mode === 'challenge'}
    />
  );
}
