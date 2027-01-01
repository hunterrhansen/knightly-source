import { router } from 'expo-router';
import type { StudyIdentity } from '../../lib/api/study-sync';
import { useFoundation } from '../../lib/auth/auth-provider';
import { Body, Page } from '../../ui';
import { SignedInMasterStudy } from './master-study-screen';
import { useStudyProgress, useToday } from './use-study-progress';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** The day's game as a step of Today's practice: it resumes where you
 * stopped, and Today sees when it is finished. */
export function DailyGameScreen() {
  const { study } = useFoundation();
  const day = useToday();
  return (
    <DailyGame
      key={JSON.stringify([study?.owner, day])}
      identity={study}
      day={day}
    />
  );
}
function DailyGame({
  identity,
  day,
}: {
  identity?: StudyIdentity;
  day: string;
}) {
  const progress = useStudyProgress(identity, day);
  if (!progress.ready)
    return (
      <Page safeArea title="Master study" onBack={leave}>
        <Body>Opening today’s game…</Body>
      </Page>
    );
  return (
    <SignedInMasterStudy
      saved={{
        exit: leave,
        resume: progress.ply,
        record: (ply) => progress.record({ ply }),
        finish: {
          label: 'Back to today’s practice',
          short: 'Done',
          onPress: leave,
        },
      }}
    />
  );
}
