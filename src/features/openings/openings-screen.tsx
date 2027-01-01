import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Chessboard, type MoveAttempt } from '../../chess/board';
import { legalMoves, uciOf } from '../../chess/move';
import { columnMax } from '../../theme/tablet';
import { createStyles } from '../../theme/theme';
import { Body, Button, Card, Notice, Page } from '../../ui';
import {
  findCard,
  newLeft,
  type Opening,
  openings,
  openingsToday,
  ready,
  type Schedule,
} from './opening-library';
import {
  answerOpening,
  loadOpeningProgress,
  localDay,
  type OpeningAnswer,
  useOpeningProgress,
} from './opening-progress';

/** The answer for giving up: graded Again, like a wrong move. */
const REVEAL = '0000';
type Mode = 'learn' | 'practice' | 'review';

/** `?today=1`, from Today's practice, goes straight to the day's reviews. */
export function OpeningsScreen() {
  const { today } = useLocalSearchParams<{ today?: string }>();
  const { schedule, error } = useOpeningProgress();
  const [selected, select] = useState<{ opening: Opening; mode: Mode }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Page
      title="Openings"
      safeArea
      onBack={selected ? () => select(undefined) : back}
    >
      {error && (
        <Notice
          title="Could not read your progress"
          message={error}
          action="Retry"
          onAction={() => void loadOpeningProgress()}
        />
      )}
      {!schedule ? (
        !error && <Notice title="Loading openings…" />
      ) : selected ? (
        <Lesson
          key={selected.opening.id}
          opening={selected.opening}
          schedule={schedule}
          start={selected.mode}
        />
      ) : today ? (
        <DailyReviews schedule={schedule} finish={back} />
      ) : (
        <Library
          schedule={schedule}
          open={(opening, mode) => select({ opening, mode })}
        />
      )}
    </Page>
  );
}

/** The day's reviews, one started opening after another. */
function DailyReviews({
  schedule,
  finish,
}: {
  schedule: Schedule;
  finish: () => void;
}) {
  const { next } = openingsToday(schedule, localDay(new Date()));
  const [id, show] = useState(next?.id);
  const opening = openings().find((item) => item.id === id);
  if (!opening)
    return (
      <Notice
        title="Openings done for today"
        action="Back to today’s practice"
        onAction={finish}
      />
    );
  return (
    <Lesson
      key={opening.id}
      opening={opening}
      schedule={schedule}
      start="review"
      daily={
        next
          ? { label: `Next: ${next.title}`, onPress: () => show(next.id) }
          : { label: 'Back to today’s practice', onPress: finish }
      }
    />
  );
}

function Library({
  schedule,
  open,
}: {
  schedule: Schedule;
  open: (opening: Opening, mode: Mode) => void;
}) {
  const styles = useStyles();
  const today = localDay(new Date());
  return (
    <View style={styles.stack}>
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
    </View>
  );
}

/** The next position to answer today, or undefined when there are none left. */
function nextReview(opening: Opening, schedule: Schedule) {
  const { due, fresh } = ready(opening, schedule, localDay(new Date()));
  const card = due[0] ?? fresh[0];
  return card === undefined ? undefined : findCard(opening, card);
}

function Lesson({
  opening,
  schedule,
  start,
  daily,
}: {
  opening: Opening;
  schedule: Schedule;
  start: Mode;
  /** Part of the day's practice: reviews only, then this. */
  daily?: { label: string; onPress: () => void };
}) {
  const styles = useStyles();
  const place = (mode: Mode, line: number) => {
    if (mode === 'review') {
      const next = nextReview(opening, schedule);
      return next ? { mode, ...next } : { mode, line, ply: Infinity };
    }
    const first = opening.lines[line]?.steps.findIndex((step) => step.card);
    return { mode, line, ply: mode === 'learn' ? 0 : (first ?? 0) };
  };
  const [at, setAt] = useState(() => place(start, 0));
  const [hinted, setHinted] = useState(false);
  const [result, setResult] = useState<OpeningAnswer & { uci: string }>();
  const [failed, setFailed] = useState<{ uci: string; hinted: boolean }>();
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const attempted = useRef<MoveAttempt | undefined>(undefined);
  const started = useRef(Date.now());
  // Counts every position shown, so a late move or answer never lands on another.
  const visit = useRef(0);
  const { mode, line: lineIndex, ply } = at;
  const line = opening.lines[lineIndex];
  if (!line) throw new Error('Opening line unavailable.');
  const step = line.steps[ply];
  const card = step?.card;
  const positionId = `${opening.id}:${lineIndex}:${ply}:${visit.current}`;
  const waiting = mode !== 'learn' && !!card && !result && !pending && !failed;
  const fen =
    (result?.correct ? step?.after : step?.fen) ??
    line.steps.at(-1)?.after ??
    '';
  const outcome = result?.correct
    ? 'Correct'
    : result?.uci === REVEAL
      ? 'Solution shown'
      : 'Not your opening move';

  const show = (next: typeof at) => {
    visit.current += 1;
    setAt(next);
    setHinted(false);
    setResult(undefined);
    setFailed(undefined);
    attempted.current = undefined;
    started.current = Date.now();
  };
  const begin = (next: Mode, index = lineIndex) => show(place(next, index));
  const advance = () => {
    if (mode === 'review') return begin('review');
    let next = ply + 1;
    // In practice the opponent's replies play themselves.
    if (mode === 'practice')
      while (line.steps[next] && !line.steps[next]?.card) next += 1;
    show({ mode, line: lineIndex, ply: next });
  };
  const submit = async (uci: string, withHint: boolean) => {
    if (lock.current || !step || !card) return;
    lock.current = true;
    setPending(true);
    setFailed(undefined);
    const token = visit.current;
    const seconds = (Date.now() - started.current) / 1000;
    try {
      const saved = await answerOpening(
        { ...step, card },
        { uci, hinted: withHint, seconds },
      );
      if (token === visit.current) setResult({ ...saved, uci });
    } catch {
      if (token === visit.current) setFailed({ uci, hinted: withHint });
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  const attempt = (move: MoveAttempt) => {
    if (!waiting || move.positionId !== positionId) return;
    attempted.current = move;
    void submit(uciOf(move), hinted);
  };

  return (
    <View style={styles.stack}>
      <Body>
        {opening.title} ·{' '}
        {mode === 'review'
          ? 'Review'
          : `Line ${lineIndex + 1} of ${opening.lines.length}`}
      </Body>
      {mode !== 'review' && <Body>{line.name}</Body>}
      {!daily && (
        <View style={styles.row}>
          {(
            [
              ['learn', 'Learn'],
              ['practice', 'Practice'],
              ['review', 'Review'],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              disabled={pending}
              variant={mode === value ? 'primary' : 'secondary'}
              onPress={() => begin(value)}
            >
              {label}
            </Button>
          ))}
        </View>
      )}
      <View style={styles.board}>
        <Chessboard
          position={{ id: positionId, fen }}
          orientation={opening.side}
          policy={
            waiting
              ? {
                  mode: 'movable',
                  sides: [opening.side],
                  moves: legalMoves(fen),
                  submissionEnabled: true,
                }
              : { mode: 'read-only' }
          }
          presentation={{ showDestinations: true, highlights: [], arrows: [] }}
          feedback={
            result
              ? {
                  attemptId: attempted.current?.attemptId ?? positionId,
                  positionId,
                  outcome: 'resolved',
                  message: outcome,
                }
              : undefined
          }
          onAttempt={attempt}
        />
      </View>
      {step ? (
        <>
          {mode === 'learn' && (
            <Body>
              Move {ply + 1} of {line.steps.length} · {step.san}
            </Body>
          )}
          {/* A review names its line only now: the name can give the move away. */}
          {mode === 'review' && result && <Body>{line.name}</Body>}
          {(mode === 'learn' || result || hinted) && step.comment && (
            <Body>{step.comment}</Body>
          )}
          {result && (
            <Notice
              title={outcome}
              message={[
                !result.correct && `Your opening plays ${step.san}.`,
                result.due && `Next review: ${result.due}.`,
              ]
                .filter(Boolean)
                .join(' ')}
            />
          )}
          {mode === 'learn' && (
            <Button onPress={advance}>{`Play ${step.san}`}</Button>
          )}
          {mode !== 'learn' && !result && !failed && (
            <>
              <Button
                disabled={pending}
                variant="secondary"
                onPress={() => setHinted(true)}
              >
                {hinted ? `Hint: ${step.san}` : 'Hint'}
              </Button>
              <Button
                disabled={pending}
                variant="text"
                onPress={() => void submit(REVEAL, true)}
              >
                Show solution
              </Button>
            </>
          )}
          {result && (
            <Button onPress={advance}>
              {mode === 'review' ? 'Next move' : 'Continue line'}
            </Button>
          )}
          {result && !result.correct && (
            <Button
              variant="secondary"
              onPress={() => {
                show(at);
                setHinted(true);
              }}
            >
              Try again
            </Button>
          )}
        </>
      ) : mode === 'review' ? (
        <Notice
          title="Reviews complete"
          message="Nothing else in this opening is due today."
          action={daily?.label}
          onAction={daily?.onPress}
        />
      ) : (
        <Notice title="Line complete" />
      )}
      {failed && (
        <Notice
          title="Answer not saved"
          message="This device could not save your answer."
          action="Try saving again"
          onAction={() => void submit(failed.uci, failed.hinted)}
        />
      )}
      {mode === 'learn' && step && (
        <Button
          disabled={ply === 0}
          variant="secondary"
          onPress={() => show({ ...at, ply: ply - 1 })}
        >
          Previous move
        </Button>
      )}
      {mode !== 'review' && (
        <>
          <View style={styles.row}>
            <Button
              disabled={pending || lineIndex === 0}
              variant="secondary"
              onPress={() => begin(mode, lineIndex - 1)}
            >
              Previous line
            </Button>
            <Button
              disabled={pending || lineIndex + 1 === opening.lines.length}
              variant="secondary"
              onPress={() => begin(mode, lineIndex + 1)}
            >
              Next line
            </Button>
          </View>
          <Button disabled={pending} variant="text" onPress={() => begin(mode)}>
            Restart line
          </Button>
        </>
      )}
    </View>
  );
}
const useStyles = createStyles((theme) => ({
  stack: { gap: theme.spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  board: { width: '100%', maxWidth: columnMax(520), alignSelf: 'center' },
}));
