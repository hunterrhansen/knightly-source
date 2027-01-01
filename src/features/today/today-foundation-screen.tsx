import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useFoundation } from '../../lib/auth/auth-provider';
import { useImportProgress } from '../games/games-api';
import { useOpeningsToday } from '../openings/opening-progress';
import { EXTRA_WATCH_HREF } from '../practice/practice-api';
import { LiveDay } from './live-day';
import { TodayScreen } from './today-screen';
import { todayState } from './today-state';
import { LiveStreakHistory } from './today-streak-calendar';
import {
  useDailyReview,
  useLearnMore,
  useLessonDeck,
} from './use-daily-review';
import { useGameProgress, useToday } from './use-study-progress';

export function TodayFoundationScreen() {
  const review = useDailyReview();
  const deck = useLessonDeck();
  const openings = useOpeningsToday();
  const { progress } = useImportProgress();
  const more = useLearnMore(() => router.push(EXTRA_WATCH_HREF));
  const { study } = useFoundation();
  const gamePly = useGameProgress(study?.owner, useToday());
  const { unavailable } = useLocalSearchParams();
  const state = todayState(
    {
      review: review.data,
      error: review.error?.message,
      accounts: progress.data?.accounts.length,
      importing: progress.data?.working,
      importStep: progress.data?.step,
      checked: progress.data && {
        done: progress.data.analysed,
        total: progress.data.target,
      },
    },
    new Date(),
  );
  return (
    <LiveStreakHistory>
      <TodayScreen
        state={state}
        openings={openings}
        gamePly={gamePly}
        deck={deck.data}
        dayCard={(date, today) => (
          <LiveDay key={date} date={date} today={today} owner={study?.owner} />
        )}
        actions={{
          open: (href) => router.push(href as Href),
          connectGames: () => router.push('/connect-games'),
          retry: () => void review.refetch(),
        }}
        learnMore={{
          onPress: () => more.mutate(),
          busy: more.isPending,
          error: more.error?.message,
        }}
        notice={unavailable ? 'That feature is not available yet' : undefined}
      />
    </LiveStreakHistory>
  );
}
