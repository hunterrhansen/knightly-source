import { Platform, Text, useWindowDimensions, View } from 'react-native';
import type { Deck } from '../../lib/api/practice-contract';
import { createStyles } from '../../theme/theme';
import { Button, Notice, Page } from '../../ui';
import type { OpeningsToday } from '../openings/opening-progress';
import { dailySession, type SessionStep } from './daily-session';
import type { TodayActions, TodayLearnMore, Tonight } from './node-card';
import { SessionCard, SessionDone } from './session-card';
import type { TodayState } from './today-state';
import { StreakButton } from './today-streak-badge';

export type { TodayActions, Tonight };

/** Room for the whole board beside the list, next to the web sidebar. */
const WIDE = 1000;

/** The day's practice as one session: one list, one button, then when it all
 * comes back. */
export function TodayScreen({
  state,
  actions,
  notice,
  learnMore,
  now = new Date(),
  openings,
  gamePly,
  deck,
}: {
  state: TodayState;
  actions: TodayActions;
  notice?: string;
  learnMore?: TodayLearnMore;
  now?: Date;
  /** Undefined until this device's opening progress is read. */
  openings?: OpeningsToday;
  /** Moves of the day's master game followed; undefined until read. */
  gamePly?: number;
  deck?: Pick<Deck, 'results' | 'card'>;
}) {
  const styles = useStyles();
  const wide = useWindowDimensions().width >= WIDE;
  const streak = 'review' in state ? state.review.streak : undefined;
  const session =
    state.kind !== 'loading' && openings && gamePly !== undefined
      ? dailySession({ state, openings, gamePly, deck, now })
      : undefined;
  const open = ({ action }: SessionStep) => {
    if (action === 'connect') actions.connectGames();
    else if (action) actions.open(action.href);
  };
  return (
    <Page title="Today" width="wide">
      {Platform.OS === 'web' && streak && (
        <View style={styles.bar}>
          <StreakButton streak={streak} />
        </View>
      )}
      {notice && <Notice title={notice} />}
      {state.kind === 'error' && (
        <Notice
          title="Your games are unavailable"
          message={state.message}
          action="Retry"
          onAction={actions.retry}
        />
      )}
      {!session ? (
        <Notice title="Loading your practice…" />
      ) : session.active ? (
        <View style={!wide && styles.column}>
          <SessionCard
            session={session}
            wide={wide}
            urgent={state.kind === 'at-risk'}
            onOpen={open}
          />
        </View>
      ) : (
        <View style={[styles.column, styles.done]}>
          <SessionDone session={session} streak={streak} />
          <KeepPracticing
            state={state}
            actions={actions}
            learnMore={learnMore}
          />
        </View>
      )}
    </Page>
  );
}

/** More after the day is done: a game still to review, then new positions,
 * then puzzles that never run out. */
function KeepPracticing({
  state,
  actions,
  learnMore,
}: {
  state: TodayState;
  actions: TodayActions;
  learnMore?: TodayLearnMore;
}) {
  const styles = useStyles();
  const game = state.kind === 'done' ? state.next : null;
  const more =
    'review' in state && state.review.learn_more > 0 ? learnMore : undefined;
  return (
    <>
      <Button
        variant="secondary"
        disabled={more?.busy}
        onPress={() =>
          game?.kind === 'game'
            ? actions.open(game.href)
            : more
              ? more.onPress()
              : actions.open('/offline-study')
        }
      >
        {game?.kind === 'game' ? 'Review your latest game' : 'Keep practicing'}
      </Button>
      {more?.error && <Text style={styles.error}>{more.error}</Text>}
    </>
  );
}

const useStyles = createStyles((theme) => ({
  bar: { flexDirection: 'row', justifyContent: 'flex-end' },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  done: { gap: theme.spacing.lg },
  error: {
    fontFamily: theme.typography.body,
    fontSize: theme.typography.size.body,
    color: theme.colors.ink,
  },
}));
