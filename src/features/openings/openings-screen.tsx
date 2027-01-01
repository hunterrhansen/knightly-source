import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useFoundation } from '../../lib/auth/auth-provider';
import { createStyles } from '../../theme/theme';
import { Body, Button, Card, Notice } from '../../ui';
import {
  type Mode,
  OpeningLesson,
  SignedInOpeningLesson,
} from './opening-lesson';
import {
  newLeft,
  type Opening,
  openings,
  openingsToday,
  ready,
  type Schedule,
} from './opening-library';
import { OpeningPage } from './opening-page';
import {
  loadOpeningProgress,
  localDay,
  useOpeningProgress,
} from './opening-progress';

/** `?today=1`, from Today's practice, goes straight to the day's reviews. */
export function OpeningsScreen() {
  const { today } = useLocalSearchParams<{ today?: string }>();
  const { schedule, error } = useOpeningProgress();
  const [selected, select] = useState<{ opening: Opening; mode: Mode }>();
  // The analysis board belongs to an account; openings do not need one.
  const Lesson =
    useFoundation().phase === 'signed-in'
      ? SignedInOpeningLesson
      : OpeningLesson;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!schedule)
    return (
      <OpeningPage title="Openings" onBack={back}>
        {error ? (
          <ReadError message={error} />
        ) : (
          <Notice title="Loading openings…" />
        )}
      </OpeningPage>
    );
  if (selected)
    return (
      <Lesson
        key={selected.opening.id}
        opening={selected.opening}
        schedule={schedule}
        start={selected.mode}
        onExit={() => select(undefined)}
      />
    );
  if (today)
    return <DailyReviews Lesson={Lesson} schedule={schedule} finish={back} />;
  return (
    <Library
      schedule={schedule}
      error={error}
      onBack={back}
      open={(opening, mode) => select({ opening, mode })}
    />
  );
}

const ReadError = ({ message }: { message: string }) => (
  <Notice
    title="Could not read your progress"
    message={message}
    action="Retry"
    onAction={() => void loadOpeningProgress()}
  />
);

/** The day's reviews, one started opening after another. */
function DailyReviews({
  Lesson,
  schedule,
  finish,
}: {
  Lesson: typeof SignedInOpeningLesson;
  schedule: Schedule;
  finish: () => void;
}) {
  const { next } = openingsToday(schedule, localDay(new Date()));
  const [id, show] = useState(next?.id);
  const opening = openings().find((item) => item.id === id);
  if (!opening)
    return (
      <OpeningPage title="Openings" onBack={finish}>
        <Notice
          title="Openings done for today"
          action="Back to today’s practice"
          onAction={finish}
        />
      </OpeningPage>
    );
  return (
    <Lesson
      key={opening.id}
      opening={opening}
      schedule={schedule}
      start="review"
      onExit={finish}
      daily={
        next
          ? {
              label: `Next: ${next.title}`,
              short: 'Next opening',
              onPress: () => show(next.id),
            }
          : {
              label: 'Back to today’s practice',
              short: 'Done',
              onPress: finish,
            }
      }
    />
  );
}

function Library({
  schedule,
  error,
  onBack,
  open,
}: {
  schedule: Schedule;
  error?: string;
  onBack: () => void;
  open: (opening: Opening, mode: Mode) => void;
}) {
  const styles = useStyles();
  const today = localDay(new Date());
  return (
    <OpeningPage title="Openings" onBack={onBack}>
      {error && <ReadError message={error} />}
      <Body>
        {newLeft(schedule, today)} new moves left today, for whichever openings
        you choose. Your progress is saved on this device.
      </Body>
      {openings().map((opening) => {
        const { due, fresh } = ready(opening, schedule, today);
        const started = opening.cards.filter((card) => schedule.has(card));
        return (
          <Card
            key={opening.id}
            eyebrow={opening.side === 'w' ? 'White' : 'Black'}
          >
            <Body>{opening.title}</Body>
            <Body>
              {started.length} of {opening.cards.length} moves started ·{' '}
              {due.length} due
            </Body>
            <View style={styles.row}>
              <Button
                accessibilityLabel={`Learn ${opening.title}`}
                onPress={() => open(opening, 'learn')}
              >
                Learn
              </Button>
              {due.length + fresh.length > 0 && (
                <Button
                  variant="secondary"
                  accessibilityLabel={`Review ${opening.title}`}
                  onPress={() => open(opening, 'review')}
                >
                  Review
                </Button>
              )}
            </View>
          </Card>
        );
      })}
    </OpeningPage>
  );
}

const useStyles = createStyles((theme) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
}));
