import { useMemo, useRef, useState } from 'react';
import { Platform, Text, useWindowDimensions, View } from 'react-native';
import type { BoardProps, MoveAttempt } from '../../chess/board';
import { gameTree } from '../../chess/line-tree';
import { moveFromUci, uciOf } from '../../chess/move';
import { type AnalysisStart, openAnalysis } from '../../lib/analysis-start';
import { useSessionScope } from '../../lib/auth/session-boundary';
import { answerHaptic } from '../../lib/haptics';
import { createStyles } from '../../theme/theme';
import {
  ActionBar,
  ActionButton,
  Body,
  Button,
  CoachBubble,
  LessonFrame,
  LessonHeader,
  praiseFor,
  Screen,
  useWideLesson,
  VerdictSheet,
} from '../../ui';
import {
  MoveStepper,
  MoveTable,
  treeBoard,
  useReviewKeys,
} from '../review/review-api';
import {
  findCard,
  type Opening,
  ready,
  type Schedule,
} from './opening-library';
import { OpeningPage } from './opening-page';
import {
  answerOpening,
  localDay,
  type OpeningAnswer,
} from './opening-progress';

/** The answer for giving up: graded Again, like a wrong move. */
const REVEAL = '0000';
/** The height kept under the board: the line's name and its moves. */
const BELOW = 84;

export type Mode = 'learn' | 'practice' | 'review';
type Props = {
  opening: Opening;
  schedule: Schedule;
  start: Mode;
  onExit: () => void;
  /** Part of the day's practice: reviews only, then this. `label` is spoken
   * and `short` fits the bar. */
  daily?: { label: string; short: string; onPress: () => void };
  /** Opens the analysis board; absent without an account. */
  onAnalyse?: (start: AnalysisStart) => void;
};
/** `ply` counts the moves played before the position; `done` has no question. */
type Place = {
  mode: Mode;
  line: number;
  ply: number;
  done?: boolean;
  /** Reached by stepping back, so the move slides the other way. */
  back?: boolean;
};

/** An opening lesson with the analysis board, for a signed-in account. */
export function SignedInOpeningLesson(props: Omit<Props, 'onAnalyse'>) {
  const { scope } = useSessionScope();
  return (
    <OpeningLesson
      {...props}
      onAnalyse={(start) => openAnalysis(scope, start)}
    />
  );
}

/** One opening on the layout puzzles use: Learn steps through a line, Practice
 * and Review ask for your moves and answer with the verdict sheet. */
export function OpeningLesson({
  opening,
  schedule,
  start,
  onExit,
  daily,
  onAnalyse,
}: Props) {
  const styles = useStyles();
  const wide = useWideLesson();
  const { width } = useWindowDimensions();
  const place = (mode: Mode, line: number): Place => {
    if (mode === 'review') {
      // The positions due today, then new ones.
      const { due, fresh } = ready(opening, schedule, localDay(new Date()));
      const card = due[0] ?? fresh[0];
      const next = card === undefined ? undefined : findCard(opening, card);
      return next ? { mode, ...next } : { mode, line, ply: 0, done: true };
    }
    const first = opening.lines[line]?.steps.findIndex((step) => step.card);
    return { mode, line, ply: mode === 'learn' ? 0 : (first ?? 0) };
  };
  const [at, setAt] = useState(() => place(start, 0));
  const [listing, list] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [hinted, setHinted] = useState(false);
  const [result, setResult] = useState<
    OpeningAnswer & { uci: string; helped: boolean }
  >();
  const [failed, setFailed] = useState<string>();
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const attempted = useRef<MoveAttempt | undefined>(undefined);
  const helped = useRef(false);
  const started = useRef(Date.now());
  // Counts every position shown, so a late move or answer never lands on another.
  const visit = useRef(0);

  const { mode, line: lineIndex, ply } = at;
  const line = opening.lines[lineIndex];
  if (!line) throw new Error('Opening line unavailable.');
  const { tree, path, san } = useMemo(() => {
    const san = line.steps.map((step) => step.san);
    return {
      san,
      tree: gameTree(null, san),
      path: line.steps.map((step) => step.uci),
    };
  }, [line]);
  const step = at.done ? undefined : line.steps[ply];
  const card = step?.card;
  const asking = mode !== 'learn' && !!card;
  const revealed = result?.uci === REVEAL;
  const solved = !!result && (result.correct || revealed);
  const wrong = !!result && !solved;
  const waiting = asking && !result && !pending && !failed;
  // An answered position shows the opening's move on the board.
  const shown = solved ? ply + 1 : ply;
  const positionId = `${opening.id}:${lineIndex}:${shown}:${visit.current}`;

  const show = (next: Place) => {
    visit.current += 1;
    setAt(next);
    setHinted(false);
    setResult(undefined);
    setFailed(undefined);
    attempted.current = undefined;
    helped.current = false;
    started.current = Date.now();
  };
  const begin = (next: Mode, index = lineIndex) => {
    list(false);
    show(place(next, index));
  };
  const goTo = (to: number) => {
    if (to >= 0 && to <= line.steps.length && to !== ply)
      show({ mode, line: lineIndex, ply: to, back: to < ply });
  };
  const advance = () => {
    if (mode === 'review') {
      const next = place('review', lineIndex);
      // With none left, the last answer stays on the board.
      return show(next.done ? { ...next, ply: shown } : next);
    }
    // The opponent's replies play themselves.
    let next = ply + 1;
    while (line.steps[next] && !line.steps[next]?.card) next += 1;
    show({ mode, line: lineIndex, ply: next });
  };
  const submit = async (uci: string) => {
    if (lock.current || !step || !card) return;
    lock.current = true;
    setPending(true);
    setFailed(undefined);
    const token = visit.current;
    const seconds = (Date.now() - started.current) / 1000;
    try {
      const saved = await answerOpening(
        { ...step, card },
        { uci, hinted: helped.current || uci === REVEAL, seconds },
      );
      if (token !== visit.current) return;
      setResult({ ...saved, uci, helped: helped.current });
      if (uci !== REVEAL) answerHaptic(saved.correct);
      if (!saved.correct) helped.current = true;
    } catch {
      if (token === visit.current) setFailed(uci);
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  const attempt = (move: MoveAttempt) => {
    if (!waiting || move.positionId !== positionId) return;
    attempted.current = move;
    void submit(uciOf(move));
  };
  const hint = () => {
    if (!waiting) return;
    if (hinted) return void submit(REVEAL);
    helped.current = true;
    setHinted(true);
  };
  const retry = () => {
    setResult(undefined);
    setHinted(false);
  };

  const orientation = flipped
    ? opening.side === 'w'
      ? 'b'
      : 'w'
    : opening.side;
  const from = at.back && !solved ? shown + 1 : shown - 1;
  const base = treeBoard({
    id: positionId,
    tree,
    path: path.slice(0, shown),
    motion:
      from >= 0 && !(at.done && mode === 'review')
        ? {
            from: path.slice(0, from),
            to: path.slice(0, shown),
            id: positionId,
            played: !!result?.correct,
          }
        : undefined,
    orientation,
    play: waiting ? attempt : undefined,
  });
  const hintAt = hinted && step ? moveFromUci(step.uci).from : undefined;
  const target = solved && step ? moveFromUci(step.uci).to : undefined;
  const board: BoardProps | undefined = base && {
    ...base,
    presentation: {
      ...base.presentation,
      ...(hintAt &&
        !result && {
          hint: { square: hintAt },
          highlights: [{ square: hintAt, tone: 'hint' }],
        }),
      ...(result?.correct &&
        target && { correct: { square: target, id: positionId } }),
    },
    ...(wrong &&
      attempted.current && {
        feedback: {
          attemptId: attempted.current.attemptId,
          positionId,
          outcome: 'rejected',
          message: 'Not your opening’s move.',
        },
      }),
  };

  const analyse =
    onAnalyse &&
    (() =>
      onAnalyse({
        key: `opening:${opening.id}:${lineIndex}`,
        // Learn shows the whole line; otherwise nothing past the answer.
        san: mode === 'learn' ? san : san.slice(0, shown),
        ply: shown,
        color: opening.side === 'w' ? 'white' : 'black',
      }));
  const nextLine = lineIndex + 1 < opening.lines.length;
  const finish = daily ?? {
    label: 'Back to openings',
    short: 'Done',
    onPress: onExit,
  };
  const primary =
    mode === 'learn'
      ? step
        ? {
            icon: 'next' as const,
            label: 'Next',
            accessibilityLabel: 'Next move',
            onPress: () => goTo(ply + 1),
          }
        : {
            icon: 'forward' as const,
            label: 'Practice',
            accessibilityLabel: 'Practice this line',
            onPress: () => begin('practice'),
          }
      : failed
        ? {
            icon: 'retry' as const,
            label: 'Save again',
            accessibilityLabel: 'Try saving again',
            onPress: () => void submit(failed),
          }
        : step
          ? undefined
          : mode === 'practice' && nextLine
            ? {
                icon: 'forward' as const,
                label: 'Next line',
                accessibilityLabel: 'Practice the next line',
                onPress: () => begin('practice', lineIndex + 1),
              }
            : {
                icon: 'forward' as const,
                label: finish.short,
                accessibilityLabel: finish.label,
                onPress: finish.onPress,
              };
  const flip = () => setFlipped(!flipped);
  useReviewKeys(
    {
      back: onExit,
      flip,
      advance: wrong ? retry : result ? advance : primary?.onPress,
      hint,
      ...(!daily && { list: () => list(true) }),
      ...(wrong && { retry, reveal: () => void submit(REVEAL) }),
      ...(mode === 'learn' && {
        previous: () => goTo(ply - 1),
        next: () => goTo(ply + 1),
        first: () => goTo(0),
      }),
    },
    !listing,
  );

  if (listing)
    return (
      <Lines
        opening={opening}
        current={lineIndex}
        mode={mode === 'practice' ? 'practice' : 'learn'}
        onBack={() => list(false)}
        onOpen={begin}
      />
    );

  const sideName = (white: boolean) => (white ? 'White' : 'Black');
  const played = line.steps[shown - 1];
  const describe = () =>
    played && {
      title: played.card
        ? `You play ${played.san}`
        : `${sideName(opening.side === 'b')} plays ${played.san}`,
      body: played.comment,
    };
  const words = () => {
    if (mode === 'learn')
      return (
        describe() ?? {
          title: 'Learn this line',
          body: 'Step forward to see each move and the reason for it.',
        }
      );
    if (failed)
      return {
        title: 'Answer not saved',
        body: 'This device could not save your answer.',
      };
    if (!step)
      return mode === 'review'
        ? {
            title: 'Reviews complete',
            body: 'Nothing else in this opening is due today.',
          }
        : {
            title: 'Line complete',
            body: nextLine
              ? 'Go on to the next line, or pick one from Lines.'
              : 'That was the last line of this opening.',
          };
    const toMove = `${sideName(opening.side === 'w')} to move`;
    if (solved) return describe() ?? { title: toMove };
    return {
      title: toMove,
      body: wrong
        ? 'Another move can be good too, but this opening plays something else.'
        : hinted
          ? step.comment || 'Move the highlighted piece.'
          : 'Find the move your opening plays.',
    };
  };
  const due = result?.due && `Next review: ${result.due}.`;
  const moves = { san, start_fen: null, analysed: false, plies: [] };
  const about = (
    <Text style={styles.about} numberOfLines={1}>
      {/* A review names its line only once answered: the name can give
                  the move away. */}
      {mode === 'review'
        ? solved
          ? `Review · ${line.name}`
          : 'Review'
        : `Line ${lineIndex + 1} of ${opening.lines.length} · ${line.name}`}
    </Text>
  );
  return (
    <Screen preset="fixed" safeAreaEdges={Platform.OS === 'web' ? ['top'] : []}>
      <LessonFrame
        bars={
          <LessonHeader
            title={opening.title}
            onBack={onExit}
            onAnalyse={mode === 'learn' ? analyse : undefined}
          />
        }
        coach={
          <>
            <CoachBubble {...words()} lines={2} />
            {wide && about}
          </>
        }
        board={board}
        orientation={orientation}
        reserve={BELOW}
        below={
          <>
            {about}
            {mode === 'learn' && (
              <MoveStepper
                game={moves}
                current={ply}
                onSelect={goTo}
                arrows={false}
              />
            )}
          </>
        }
        side={
          wide
            ? {
                // Only Learn lists the line: its moves are the answers.
                panel: mode === 'learn' && (
                  <MoveTable game={moves} current={ply} onSelect={goTo} />
                ),
              }
            : undefined
        }
        compact={width < 600}
        fadeSheet
        sheet={(fill) =>
          wrong ? (
            <VerdictSheet
              fill={fill}
              tone="wrong"
              title="Not your opening’s move"
              body={due}
              secondary={{
                label: 'Show move',
                onPress: () => void submit(REVEAL),
              }}
              primary={{ label: 'Try again', onPress: retry }}
            />
          ) : result ? (
            <VerdictSheet
              fill={fill}
              tone="right"
              badge={!revealed}
              title={
                revealed
                  ? 'Here’s the move'
                  : result.helped
                    ? 'Solved with help'
                    : praiseFor(positionId)
              }
              body={due}
              primary={{ label: 'Continue', advances: true, onPress: advance }}
            >
              {analyse && (
                <Button variant="secondary" icon="review" onPress={analyse}>
                  Analyse
                </Button>
              )}
            </VerdictSheet>
          ) : undefined
        }
        actions={
          <ActionBar>
            {!daily && (
              <ActionButton
                icon="list"
                label="Lines"
                accessibilityLabel={`Choose from ${opening.lines.length} lines`}
                shortcut="L"
                disabled={pending}
                onPress={() => list(true)}
              />
            )}
            {mode !== 'review' && (
              <ActionButton
                icon="first"
                label="Start"
                accessibilityLabel="Restart line"
                disabled={pending || (mode === 'learn' && !ply)}
                onPress={() => begin(mode)}
              />
            )}
            <ActionButton
              icon="flip"
              label="Flip"
              accessibilityLabel="Flip board"
              shortcut="F"
              onPress={flip}
            />
            {mode === 'learn' && (
              <ActionButton
                icon="previous"
                label="Back"
                accessibilityLabel="Previous move"
                shortcut="ArrowLeft"
                disabled={!ply}
                onPress={() => goTo(ply - 1)}
              />
            )}
            {asking && !failed && (
              <ActionButton
                icon="hint"
                label={hinted ? 'Show move' : 'Hint'}
                shortcut="H"
                disabled={!waiting}
                onPress={hint}
              />
            )}
            {primary && <ActionButton {...primary} primary />}
          </ActionBar>
        }
      />
    </Screen>
  );
}

/** Choose a line to learn or practice, or review what is due. */
function Lines({
  opening,
  current,
  mode: first,
  onBack,
  onOpen,
}: {
  opening: Opening;
  current: number;
  mode: 'learn' | 'practice';
  onBack: () => void;
  onOpen: (mode: Mode, line?: number) => void;
}) {
  const styles = useStyles();
  const [mode, choose] = useState(first);
  return (
    <OpeningPage title={opening.title} onBack={onBack}>
      <View style={styles.row}>
        <Button
          variant={mode === 'learn' ? 'primary' : 'secondary'}
          onPress={() => choose('learn')}
        >
          Learn
        </Button>
        <Button
          variant={mode === 'practice' ? 'primary' : 'secondary'}
          onPress={() => choose('practice')}
        >
          Practice
        </Button>
        <Button variant="secondary" onPress={() => onOpen('review')}>
          Review
        </Button>
      </View>
      <Body>
        {mode === 'learn'
          ? 'Step through a line with its notes.'
          : 'Play your moves; the replies play themselves.'}
      </Body>
      {opening.lines.map((line, i) => (
        <Button
          key={line.steps.map((step) => step.uci).join()}
          variant="secondary"
          icon={i === current ? 'check' : undefined}
          onPress={() => onOpen(mode, i)}
        >
          {`${i + 1}. ${line.name}`}
        </Button>
      ))}
    </OpeningPage>
  );
}

const useStyles = createStyles((theme) => ({
  about: {
    color: theme.colors.inkMuted,
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    justifyContent: 'center',
  },
}));
