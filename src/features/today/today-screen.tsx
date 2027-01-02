import { type ReactNode, useState } from 'react';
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
  addDays,
  Button,
  Notice,
  OptionsButton,
  Page,
  SettingsPicker,
  todayOf,
} from '../../ui';
import type { OpeningsToday } from '../openings/opening-progress';
import { themeHref } from '../practice/practice-api';
import { dailySession, type SessionStep } from './daily-session';
import { dayTitle } from './day-log';
import type { TodayActions, TodayLearnMore, Tonight } from './node-card';
import { useSelectedDay } from './selected-day';
import { SessionCard, SessionDone } from './session-card';
import type { TodayState } from './today-state';
import { StreakButton } from './today-streak-badge';
import { TodayStreakCalendar } from './today-streak-calendar';

export type { TodayActions, Tonight };

/** Room for the whole board beside the list, next to the web sidebar. */
const WIDE = 1000;
/** How far ahead a day can be chosen: later reviews are too likely to move. */
const AHEAD_DAYS = 7;

/** The day's practice as one session: one list, one button, then when it all
 * comes back. The week above it opens any other day to read. It is one screen:
 * it scrolls only when large text or a small phone leaves no room. */
export function TodayScreen({
  state,
  actions,
  notice,
  learnMore,
  now = new Date(),
  openings,
  gamePly,
  deck,
  dayCard,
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
  /** A day other than today; without it there is no week to choose from. */
  dayCard?: (date: string, today: string) => ReactNode;
}) {
  const styles = useStyles();
  const wide = useWindowDimensions().width >= WIDE && !tablet;
  const streak = 'review' in state ? state.review.streak : undefined;
  const today = streak ? todayOf(streak.week) : '';
  const { date, select } = useSelectedDay(today);
  const away = date !== today;
  const session =
    state.kind !== 'loading' && openings && gamePly !== undefined
      ? dailySession({ state, openings, gamePly, deck, now })
      : undefined;
  const open = ({ action }: SessionStep) => {
    if (action === 'connect') actions.connectGames();
    else if (action) actions.open(action.href);
  };
  return (
    <Page title={dayTitle(date, today)} width="wide" fill>
      {Platform.OS === 'web' && streak && (
        <View style={styles.bar}>
          {away && (
            <Button
              variant="text"
              style={styles.back}
              onPress={() => select(today)}
            >
              Today
            </Button>
          )}
          <View style={styles.streak}>
            <StreakButton streak={streak} />
          </View>
        </View>
      )}
      {streak && dayCard && (
        <View style={[styles.column, styles.week]}>
          <TodayStreakCalendar
            streak={streak}
            atRisk={state.kind === 'at-risk'}
            selection={{
              date,
              last: addDays(today, AHEAD_DAYS),
              onSelect: select,
            }}
          />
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
      {away && dayCard ? (
        <View style={styles.column}>{dayCard(date, today)}</View>
      ) : !session ? (
        <Notice title="Loading your practice…" />
      ) : session.active ? (
        <View style={!wide && [styles.column, styles.fill]}>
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
  const choices = extra && (
    <OptionsButton>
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
    </OptionsButton>
  );
  return (
    <>
      <View style={styles.more}>
        {choices && <View style={styles.choices}>{choices}</View>}
        <Button
          variant="secondary"
          style={styles.next}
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
      </View>
      {more?.error && <Text style={styles.error}>{more.error}</Text>}
    </>
  );
}

const useStyles = createStyles((theme) => ({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  // Its label lines up with the page.
  back: { marginLeft: -theme.spacing.md },
  streak: { marginLeft: 'auto' },
  // Close under the header and over the card it belongs to.
  week: { marginTop: -theme.spacing.md, marginBottom: -theme.spacing.md },
  column: { width: '100%', maxWidth: columnMax(480), alignSelf: 'center' },
  fill: { flexGrow: 1, flexShrink: 1 },
  done: { gap: theme.spacing.lg },
  // Room for the word Options; the button takes the rest of the row.
  choices: { minWidth: 80 },
  next: { flexGrow: 1, flexShrink: 1 },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  error: {
    ...theme.typography.body,
    fontSize: theme.typography.size.body,
    color: theme.colors.ink,
  },
}));
