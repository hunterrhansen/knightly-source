import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  OptionsButton,
  Screen,
  useWideLesson,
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
import { answerOpening, localDay } from './opening-progress';

/** The answer for giving up: graded Again, like a wrong move. */
const REVEAL = '0000';
/** How long an answer's mark stays before the line goes on, or takes another try. */
const PAUSE = 900;
/** Wrong tries before the move is shown, so nobody is stuck. */
const TRIES = 2;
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

/** One opening on the layout puzzles use. You play every one of your moves: in
 * Learn an arrow shows it, in Practice and Review you remember it. The answer
 * is marked on the board, then the opponent replies and the line goes on. */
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
  /** The move is shown, to be played. */
  const [told, setTold] = useState(false);
  const [misses, setMisses] = useState(0);
  const [result, setResult] = useState<{
    correct: boolean;
    attempt: MoveAttempt;
  }>();
  const [failed, setFailed] = useState<MoveAttempt | typeof REVEAL>();
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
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
  const solved = !!result?.correct;
  const wrong = !!result && !solved;
  const waiting = !!card && !result && !pending && !failed;
  const showing = !!card && (mode === 'learn' || told || misses >= TRIES);
  // An answered position shows the opening's move on the board.
  const shown = solved ? ply + 1 : ply;
  const positionId = `${opening.id}:${lineIndex}:${shown}:${visit.current}`;

  const show = (next: Place) => {
    visit.current += 1;
    setAt(next);
    setHinted(false);
    setTold(false);
    setMisses(0);
    setResult(undefined);
    setFailed(undefined);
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
    // The opponent's reply plays itself.
    const reply = line.steps[ply + 1];
    show({ mode, line: lineIndex, ply: ply + (reply && !reply.card ? 2 : 1) });
  };
  const submit = async (answer: MoveAttempt | typeof REVEAL) => {
    if (lock.current || !step || !card) return;
    lock.current = true;
    setPending(true);
    setFailed(undefined);
    const token = visit.current;
    const seconds = (Date.now() - started.current) / 1000;
    const uci = answer === REVEAL ? REVEAL : uciOf(answer);
    try {
      // Learn shows the moves, so it never counts as remembering them.
      if (mode !== 'learn')
        await answerOpening(
          { ...step, card },
          { uci, hinted: helped.current || uci === REVEAL, seconds },
        );
      if (token !== visit.current) return;
      const correct = uci === step.uci;
      if (!correct) helped.current = true;
      if (answer === REVEAL) return setTold(true);
      setResult({ correct, attempt: answer });
      answerHaptic(correct);
    } catch {
      if (token === visit.current) setFailed(answer);
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  const attempt = (move: MoveAttempt) => {
    if (waiting && move.positionId === positionId) void submit(move);
  };
  const hint = () => {
    if (!waiting || showing) return;
    if (hinted) return void submit(REVEAL);
    helped.current = true;
    setHinted(true);
  };
  const retry = () => {
    setResult(undefined);
    setMisses(misses + 1);
  };
  // Your last move before this one, to play again.
  const earlier = line.steps.slice(0, ply).findLastIndex((item) => item.card);

  // What happens by itself after a pause: on from a right answer, another try
  // after a wrong one, and the opponent's move where a line starts with one.
  const proceed = listing
    ? undefined
    : wrong
      ? retry
      : solved
        ? advance
        : step && !card
          ? () => goTo(ply + 1)
          : undefined;
  const latest = useRef(proceed);
  latest.current = proceed;
  const cue = proceed && `${positionId}:${result?.attempt.attemptId ?? ''}`;
  useEffect(() => {
    if (!cue) return;
    const timer = setTimeout(() => latest.current?.(), PAUSE);
    return () => clearTimeout(timer);
  }, [cue]);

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
            played: solved,
          }
        : undefined,
    orientation,
    play: waiting ? attempt : undefined,
  });
  const answer = step && moveFromUci(step.uci);
  const board: BoardProps | undefined = base && {
    ...base,
    presentation: {
      ...base.presentation,
      ...(showing &&
        answer &&
        !result && { arrows: [{ ...answer, tone: 'hint' }] }),
      ...(hinted &&
        answer &&
        !result && {
          hint: { square: answer.from },
          highlights: [{ square: answer.from, tone: 'hint' }],
        }),
      ...(solved &&
        answer && { correct: { square: answer.to, id: positionId } }),
      // The wrong move stays on the board with its cross, then goes back.
      ...(wrong && {
        highlights: [
          { square: result.attempt.from, tone: 'error', badge: false },
          { square: result.attempt.to, tone: 'error' },
        ],
        preview: {
          fen: playedFen(base.position.fen, result.attempt),
          attemptId: result.attempt.attemptId,
          positionId,
        },
      }),
    },
    ...(wrong && {
      feedback: {
        attemptId: result.attempt.attemptId,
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
  const primary = failed
    ? {
        icon: 'retry' as const,
        label: 'Save again',
        accessibilityLabel: 'Try saving again',
        onPress: () => void submit(failed),
      }
    : step
      ? undefined
      : mode === 'learn'
        ? {
            icon: 'forward' as const,
            label: 'Practice',
            accessibilityLabel: 'Practice this line',
            onPress: () => begin('practice'),
          }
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
      advance: primary?.onPress,
      hint,
      ...(!daily && { list: () => list(true) }),
      ...(mode === 'learn' && {
        previous: () => goTo(earlier),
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
  const words = () => {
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
        : mode === 'learn'
          ? {
              title: 'Line learned',
              body: 'Now practice it from memory.',
            }
          : {
              title: 'Line complete',
              body: nextLine
                ? 'Go on to the next line, or pick one in Options.'
                : 'That was the last line of this opening.',
            };
    if (!card)
      return {
        title: line.name,
        body: `${sideName(opening.side === 'b')} starts.`,
      };
    if (solved) return { title: `You play ${step.san}`, body: step.comment };
    if (wrong)
      return {
        title: 'Not your opening’s move',
        body: 'It can still be a good move, but this opening plays another.',
      };
    if (showing) return { title: `Play ${step.san}`, body: step.comment };
    // Your last move's note stays while you look for the next one.
    const before = mode === 'practice' ? line.steps[earlier] : undefined;
    return {
      title: misses ? 'Try again' : `${sideName(opening.side === 'w')} to move`,
      body: hinted
        ? step.comment || 'Move the highlighted piece.'
        : before?.comment && !misses
          ? `${before.san}: ${before.comment}`
          : 'Find the move your opening plays.',
    };
  };
  const moves = {
    san: san.slice(0, shown),
    start_fen: null,
    analysed: false,
    plies: [],
  };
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
        bars={<LessonHeader title={opening.title} onBack={onExit} />}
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
            {mode === 'learn' && shown > 0 && (
              <MoveStepper
                game={moves}
                current={shown}
                onSelect={goTo}
                arrows={false}
              />
            )}
          </>
        }
        side={
          wide
            ? {
                panel: mode === 'learn' && (
                  <MoveTable game={moves} current={shown} onSelect={goTo} />
                ),
              }
            : undefined
        }
        compact={width < 600}
        actions={
          <ActionBar>
            <OptionsButton
              options={[
                { icon: 'flip', label: 'Flip board', onPress: flip },
                // Not while a move is asked for: the engine could give it away.
                ...(analyse && (mode === 'learn' || !step)
                  ? [
                      {
                        icon: 'review' as const,
                        label: 'Analyse',
                        onPress: analyse,
                      },
                    ]
                  : []),
                ...(mode === 'review'
                  ? []
                  : [
                      {
                        icon: 'first' as const,
                        label: 'Restart line',
                        disabled: pending,
                        onPress: () => begin(mode),
                      },
                    ]),
                ...(daily
                  ? []
                  : [
                      {
                        icon: 'list' as const,
                        label: `Choose from ${opening.lines.length} lines`,
                        disabled: pending,
                        onPress: () => list(true),
                      },
                    ]),
              ]}
            />
            {mode === 'learn' && (
              <ActionButton
                icon="previous"
                label="Back"
                accessibilityLabel="Previous move"
                shortcut="ArrowLeft"
                secondary
                disabled={earlier < 0}
                onPress={() => goTo(earlier)}
              />
            )}
            {mode !== 'learn' && card && !failed && !showing && (
              <ActionButton
                icon="hint"
                label={hinted ? 'Show move' : 'Hint'}
                shortcut="H"
                secondary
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

/** The position after a legal move that is not the opening's. */
function playedFen(fen: string, move: MoveAttempt) {
  const chess = new Chess(fen);
  chess.move(move);
  return chess.fen();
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
          ? 'Play a line with its moves shown.'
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
