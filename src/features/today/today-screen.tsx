import { useState } from 'react';
import { Platform, Text, useWindowDimensions, View } from 'react-native';
import type { Deck } from '../../lib/api/practice-contract';
import {
  puzzleChoice,
  puzzleOpenings,
  puzzleThemes,
} from '../../lib/puzzle-settings';
import { columnMax, tablet } from '../../theme/tablet';
import { createStyles } from '../../theme/theme';
import {
  Button,
  Notice,
  Page,
  SettingsPicker,
  SettingsSection,
} from '../../ui';
import type { OpeningsToday } from '../openings/opening-progress';
import { themeHref } from '../practice/practice-api';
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
  const wide = useWindowDimensions().width >= WIDE && !tablet;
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
            studying={openings?.studying ?? []}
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
  studying,
}: {
  state: TodayState;
  actions: TodayActions;
  learnMore?: TodayLearnMore;
  /** The openings started on this device, by id. */
  studying: readonly string[];
}) {
  const styles = useStyles();
  const game = state.kind === 'done' ? state.next : null;
  const more =
    'review' in state && state.review.learn_more > 0 ? learnMore : undefined;
  // One choice for both menus: picking a theme clears the opening, and back.
  const [choice, setChoice] = useState('any');
  const chosen = puzzleChoice(choice);
  const studied = puzzleOpenings.filter(({ value }) =>
    studying.includes(value),
  );
  // Extra practice opens once the day's lesson is finished.
  const lesson = 'review' in state ? state.review.lesson : undefined;
  const extra = !!lesson?.total && lesson.done >= lesson.total;
  return (
    <>
      {extra && (
        <SettingsSection>
          <SettingsPicker
            label="Puzzle theme"
            value={chosen && !chosen.openings ? choice : 'any'}
            onChange={setChoice}
            options={[{ value: 'any', label: 'Automatic' }, ...puzzleThemes]}
          />
          <SettingsPicker
            label="Opening"
            value={chosen?.openings ? choice : 'any'}
            onChange={setChoice}
            options={[
              { value: 'any', label: 'Any' },
              ...(studied.length > 1
                ? [
                    {
                      value: studied.map(({ value }) => value).join(','),
                      label: 'Your openings',
                    },
                  ]
                : []),
              ...studied,
              ...puzzleOpenings.filter((other) => !studied.includes(other)),
            ]}
          />
        </SettingsSection>
      )}
      <Button
        variant="secondary"
        disabled={more?.busy}
        onPress={() =>
          chosen
            ? actions.open(themeHref(chosen.value))
            : game?.kind === 'game'
              ? actions.open(game.href)
              : more
                ? more.onPress()
                : actions.open('/offline-study')
        }
      >
        {chosen
          ? `Practice: ${chosen.label}`
          : game?.kind === 'game'
            ? 'Review your latest game'
            : 'Keep practicing'}
      </Button>
      {more?.error && <Text style={styles.error}>{more.error}</Text>}
    </>
  );
}

const useStyles = createStyles((theme) => ({
  bar: { flexDirection: 'row', justifyContent: 'flex-end' },
  column: { width: '100%', maxWidth: columnMax(480), alignSelf: 'center' },
  done: { gap: theme.spacing.lg },
  error: {
    ...theme.typography.body,
    fontSize: theme.typography.size.body,
    color: theme.colors.ink,
  },
}));
