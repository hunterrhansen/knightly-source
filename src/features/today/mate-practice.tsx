import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Text, useWindowDimensions } from 'react-native';
import type { BoardProps, MoveAttempt } from '../../chess/board';
import { gameTree } from '../../chess/line-tree';
import { applyMove, moveFromUci, uciOf } from '../../chess/move';
import { type AnalysisStart, openAnalysis } from '../../lib/analysis-start';
import { useSessionScope } from '../../lib/auth/session-boundary';
import { answerHaptic } from '../../lib/haptics';
import { createStyles } from '../../theme/theme';
import {
  ActionBar,
  ActionButton,
  CoachBubble,
  LessonFrame,
  LessonHeader,
  LessonTopBar,
  OptionsButton,
  praiseFor,
  Screen,
  useWideLesson,
  VerdictSheet,
} from '../../ui';
import { AnalyseButton } from '../practice/practice-api';
import { treeBoard, useReviewKeys } from '../review/review-api';
import mates from './mates.json';
import type { useStudyProgress } from './use-study-progress';

const MINUTES = 15;
/** The height kept under the board for the time left. */
const BELOW = 40;

type Props = {
  day: string;
  progress: ReturnType<typeof useStudyProgress>;
  exit: () => void;
  /** Opens the analysis board; absent without an account. */
  onAnalyse?: (start: AnalysisStart) => void;
};

/** Mate in one with the analysis board, for a signed-in account. */
export function SignedInMatePractice(props: Omit<Props, 'onAnalyse'>) {
  const { scope } = useSessionScope();
  return (
    <MatePractice
      {...props}
      onAnalyse={(start) => openAnalysis(scope, start)}
    />
  );
}

/** Timed mate-in-one puzzles on the layout every other puzzle uses. */
export function MatePractice({ day, progress, exit, onAnalyse }: Props) {
  const styles = useStyles();
  const wide = useWideLesson();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(
    () => Math.floor(Date.parse(day) / 86400000) + progress.solved,
  );
  const [missed, setMissed] = useState<MoveAttempt>();
  const [misses, setMisses] = useState(0);
  const [hints, setHints] = useState(0);
  const [ended, setEnded] = useState<'solved' | 'shown'>();
  const [paused, pause] = useState(false);
  // One answer per puzzle, however fast a second one arrives.
  const settled = useRef(-1);

  const { fen, tree, san, uci } = useMemo(() => {
    const fen = mates[index % mates.length] ?? '';
    const mate = new Chess(fen)
      .moves({ verbose: true })
      .find((move) => move.san.endsWith('#'));
    if (!mate) throw new Error('Mate puzzle unavailable.');
    return {
      fen,
      san: mate.san,
      uci: mate.lan,
      tree: gameTree(fen, [mate.san]),
    };
  }, [index]);
  const side = fen.includes(' w ') ? 'w' : 'b';
  const answer = moveFromUci(uci);
  const { record, seconds, solved } = progress;
  const complete = seconds >= MINUTES * 60;
  const running = !paused && !ended && !complete;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') record({ seconds: 1 });
    }, 1000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') pause(true);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [running, record]);

  const waiting = !paused && !ended && !missed;
  const positionId = `mate:${index}:${ended ? 1 : 0}`;
  const end = (how: 'solved' | 'shown') => {
    if (settled.current === index) return;
    settled.current = index;
    setMissed(undefined);
    setEnded(how);
    if (how === 'solved') record({ solved: 1 });
  };
  const attempt = (move: MoveAttempt) => {
    if (!waiting || move.positionId !== positionId) return;
    const right = uciOf(move) === uci;
    answerHaptic(right);
    if (right) return end('solved');
    setMissed(move);
    setMisses(misses + 1);
  };
  const hint = () => {
    if (waiting && hints < 2) setHints(hints + 1);
  };
  const next = () => {
    setEnded(undefined);
    setHints(0);
    setIndex(index + 1);
  };
  const retry = () => setMissed(undefined);

  const base = treeBoard({
    id: positionId,
    tree,
    path: ended ? [uci] : [],
    motion: ended && {
      from: [],
      to: [uci],
      id: positionId,
      played: ended === 'solved',
    },
    orientation: side,
    play: waiting ? attempt : undefined,
  });
  const board: BoardProps | undefined = base && {
    ...base,
    presentation: {
      ...base.presentation,
      ...(waiting && hints > 0 && { hint: { square: answer.from } }),
      ...(waiting && hints > 1 && { arrows: [{ ...answer, tone: 'hint' }] }),
      ...(ended === 'solved' && {
        correct: { square: answer.to, id: positionId },
      }),
      ...(missed && {
        highlights: [
          { square: missed.from, tone: 'error', badge: false },
          { square: missed.to, tone: 'error' },
        ],
        preview: {
          fen: applyMove(fen, missed).fen,
          attemptId: missed.attemptId,
          positionId,
        },
      }),
    },
    ...(missed && {
      feedback: {
        attemptId: missed.attemptId,
        positionId,
        outcome: 'rejected',
        message: 'That leaves an escape.',
      },
    }),
  };

  const analyse =
    onAnalyse && ended
      ? () =>
          onAnalyse({
            key: `mate:${fen}`,
            startFen: fen,
            san: [san],
            ply: 0,
            color: side === 'w' ? 'white' : 'black',
          })
      : undefined;
  useReviewKeys({
    back: exit,
    hint,
    ...(ended && { advance: next }),
    ...(missed && { retry, reveal: () => end('shown') }),
  });

  const toMove = side === 'w' ? 'White' : 'Black';
  const words = paused
    ? { title: 'Paused', body: 'The clock is stopped.' }
    : ended
      ? {
          title: ended === 'solved' ? 'Solved' : 'Solution',
          body: `${san} is checkmate.`,
        }
      : {
          title: `${toMove} to move`,
          body: hints
            ? 'Look at the highlighted piece.'
            : 'Find checkmate in one move.',
        };
  const count = `${solved} solved`;
  const about = (
    <Text style={styles.about} numberOfLines={1}>
      {`${complete ? `${MINUTES} minutes complete` : `${clock(MINUTES * 60 - seconds)} left`} · ${count}`}
    </Text>
  );
  const minutes = Math.min(MINUTES, Math.floor(seconds / 60));
  return (
    <Screen preset="fixed" safeAreaEdges={['top']}>
      <LessonFrame
        bars={
          <>
            <LessonHeader hidden title="Mate in one" onClose={exit} />
            <LessonTopBar
              done={minutes}
              current={minutes}
              total={MINUTES}
              misses={misses}
              onExit={exit}
              exitLabel="Exit puzzles, progress is saved"
            />
          </>
        }
        coach={
          <>
            <CoachBubble {...words} lines={2} />
            {wide && about}
          </>
        }
        board={board}
        orientation={side}
        reserve={BELOW}
        below={about}
        side={wide ? { panel: null } : undefined}
        compact={width < 600}
        sheet={(filled) =>
          ended ? (
            <VerdictSheet
              fill={filled}
              tone="right"
              badge={ended === 'solved'}
              title={
                ended === 'solved' ? praiseFor(positionId) : 'Here’s the move'
              }
              evalText={count}
              body={
                complete
                  ? `${san} is checkmate. ${MINUTES} minutes complete.`
                  : `${san} is checkmate.`
              }
              secondary={
                complete ? { label: 'Done', onPress: exit } : undefined
              }
              primary={{ label: 'Continue', advances: true, onPress: next }}
            >
              {analyse && <AnalyseButton onPress={analyse} />}
            </VerdictSheet>
          ) : missed ? (
            <VerdictSheet
              fill={filled}
              tone="wrong"
              title="Not quite"
              body="That leaves an escape."
              secondary={{ label: 'Solution', onPress: () => end('shown') }}
              primary={{ label: 'Try again', onPress: retry }}
            />
          ) : undefined
        }
        actions={
          <ActionBar>
            {!complete && !paused && (
              <OptionsButton
                options={[
                  {
                    icon: 'clock',
                    label: 'Pause',
                    onPress: () => pause(true),
                  },
                ]}
              />
            )}
            {paused ? (
              <ActionButton
                icon="forward"
                label="Resume"
                primary
                onPress={() => pause(false)}
              />
            ) : (
              <ActionButton
                icon="hint"
                label={hints ? 'Show move' : 'Hint'}
                shortcut="H"
                disabled={!waiting || hints > 1}
                onPress={hint}
              />
            )}
          </ActionBar>
        }
        fadeSheet
      />
    </Screen>
  );
}

export function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const useStyles = createStyles((theme) => ({
  about: {
    color: theme.colors.inkMuted,
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
  },
}));
