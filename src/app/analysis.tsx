import { useRouter } from 'expo-router';
import { AnalysisScreen } from '../features/analysis/analysis-screen';
export default function Screen() {
  const router = useRouter();
  return (
    <AnalysisScreen
      onExit={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}
