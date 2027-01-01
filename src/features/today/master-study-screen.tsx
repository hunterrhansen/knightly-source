import { Chess } from 'chess.js';
import { useMemo, useState } from 'react';
import { Platform, Text, useWindowDimensions, View } from 'react-native';
import type { BoardProps, Feedback } from '../../chess/board';
import { gameTree, nodesAlong } from '../../chess/line-tree';
import { type AnalysisStart, openAnalysis } from '../../lib/analysis-start';
import type { GameDetail } from '../../lib/api/review-contract';
import { useSessionScope } from '../../lib/auth/session-boundary';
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
  ScreenContent,
  useWideLesson,
} from '../../ui';
import {
  MoveStepper,
  MoveTable,
  playerBands,
  treeBoard,
  useReviewKeys,
} from '../review/review-api';
import {
  dailyGame,
  library,
  type MasterGame,
  openings,
  replay,
  studySide,
} from './master-study';

type SavedLesson = {
  resume: number;
  record: (ply: number) => void;
  /** What follows the game; `label` is spoken and `short` fits the bar. */
  finish: { label: string; short: string; onPress: () => void };
  exit: () => void;
};
type Props = {
  saved: SavedLesson;
  /** Opens the analysis board; absent without an account. */
  onAnalyse?: (start: AnalysisStart) => void;
};

/** Master study with the analysis board, for a signed-in account. */
export function SignedInMasterStudy({ saved }: Pick<Props, 'saved'>) {
  const { scope } = useSessionScope();
  return (
    <MasterStudyScreen
      saved={saved}
      onAnalyse={(start) => openAnalysis(scope, start)}
    />
  );
}

export function MasterStudyScreen({ saved, onAnalyse }: Props) {
  const [daily] = useState(() => dailyGame(new Date()));
  const [game, select] = useState(daily);
  const [browsing, browse] = useState(false);
  const study = useStudy(game, game === daily ? saved : undefined);
  if (browsing)
    return (
      <Library
        opening={game.opening}
        onBack={() => browse(false)}
        onSelect={(next) => {
          if (next !== game) study.reset(next === daily ? saved.resume : 0);
          select(next);
          browse(false);
        }}
      />
    );
  return (
    <Lesson
      game={game}
      study={study}
      saved={saved}
      onBrowse={() => browse(true)}
      onAnalyse={onAnalyse}
    />
  );
}

function Library({
  opening: first,
  onBack,
  onSelect,
}: {
  opening: string;
  onBack: () => void;
  onSelect: (game: MasterGame) => void;
}) {
  const styles = useStyles();
  const [opening, filter] = useState(first);
  return (
    <Screen
      safeAreaEdges={Platform.OS === 'web' ? ['top', 'bottom'] : ['bottom']}
    >
      <LessonHeader title="Master games" onBack={onBack} />
      <ScreenContent style={styles.library}>
        <View style={styles.row}>
          {openings.map((name) => (
            <Button
              key={name}
              variant={opening === name ? 'primary' : 'secondary'}
              onPress={() => filter(name)}
            >
              {name}
            </Button>
          ))}
        </View>
        <Body>
          {opening} · Play as {opening === 'London' ? 'White' : 'Black'}
        </Body>
        {library
          .filter((g) => g.opening === opening)
          .map((g) => (
            <Button
              key={g.score}
              variant="secondary"
              onPress={() => onSelect(g)}
            >
              {`${g.white} – ${g.black} · ${g.date.slice(0, 4)}`}
            </Button>
          ))}
      </ScreenContent>
    </Screen>
  );
}

type Motion = { from: number; to: number; id: string; played: boolean };
type StudyState = {
  /** Moves played on the board. */
  ply: number;
  /** The furthest move shown: the list stops there, so it gives nothing away. */
  seen: number;
  flipped: boolean;
  motion?: Motion;
  /** A move of yours that was not the game's, at `ply`. */
  other?: { san: string; feedback: Feedback };
};
const opening = (ply: number): StudyState => ({
  ply,
  seen: ply,
  flipped: false,
});

/** Where the study of one game stands; `saved` keeps the day's game. */
function useStudy(game: MasterGame, saved?: SavedLesson) {
  const length = game.score.split(' ').length;
  const [state, set] = useState(() =>
    opening(Math.min(length, saved?.resume ?? 0)),
  );
  const jump = (to: number, played = false) => {
    if (to < 0 || to > length || to === state.ply) return;
    set({
      ply: to,
      seen: Math.max(state.seen, to),
      flipped: state.flipped,
      motion: {
        from: state.ply,
        to,
        id: `master-step:${state.ply}:${to}:${(Number(state.motion?.id.split(':')[3]) || 0) + 1}`,
        played,
      },
    });
    if (to > state.ply) saved?.record(to);
  };
  return {
    state,
    jump,
    reset: (ply: number) => set(opening(ply)),
    flip: () => set({ ...state, flipped: !state.flipped }),
    missed: (other: StudyState['other']) => set({ ...state, other }),
  };
}

/** One game on the board layout every other game uses. You play the studied
 * side's moves or step through them; nothing is graded. */
function Lesson({
  game,
  study,
  saved,
  onBrowse,
  onAnalyse,
}: {
  game: MasterGame;
  study: ReturnType<typeof useStudy>;
  saved: SavedLesson;
  onBrowse: () => void;
  onAnalyse?: Props['onAnalyse'];
}) {
  const styles = useStyles();
  const wide = useWideLesson();
  const { width } = useWindowDimensions();
  const { ply, seen, flipped, motion, other } = study.state;
  const { moves, points } = useMemo(() => replay(game), [game]);
  const line = useMemo(() => {
    const tree = gameTree(
      null,
      moves.map((move) => move.san),
    );
    const path = moves.map((move) => move.lan);
    return {
      tree,
      path,
      fens: [tree.fen, ...nodesAlong(tree, path).map((node) => node.fen)],
    };
  }, [moves]);
  const side = studySide(game);
  const orientation = flipped ? (side === 'w' ? 'b' : 'w') : side;
  const master = side === 'w' ? game.white : game.black;
  const fen = line.fens[ply] ?? line.tree.fen;
  const previous = moves[ply - 1];
  const next = moves[ply];
  const asking = next?.color === side;
  const key = asking && game.points[ply] !== undefined;
  const found = !!motion?.played && motion.to === ply;

  const shown = treeBoard({
    id: String(ply),
    tree: line.tree,
    path: line.path.slice(0, ply),
    motion: motion && {
      ...motion,
      from: line.path.slice(0, motion.from),
      to: line.path.slice(0, motion.to),
    },
    orientation,
    play: asking
      ? (attempt) => {
          if (attempt.positionId !== String(ply)) return;
          const san = new Chess(fen).move(attempt).san;
          if (san === next.san) study.jump(ply + 1, true);
          else
            study.missed({
              san,
              feedback: {
                attemptId: attempt.attemptId,
                positionId: attempt.positionId,
                // Not "rejected": another move can be as good as the game's.
                outcome: 'resolved',
                message: `You chose ${san}. ${master} played ${next.san}.`,
              },
            });
        }
      : undefined,
  });
  const board: BoardProps | undefined = shown && {
    ...shown,
    ...(other && { feedback: other.feedback }),
    presentation: {
      ...shown.presentation,
      ...(other &&
        next && { arrows: [{ from: next.from, to: next.to, tone: 'line' }] }),
      ...(found &&
        motion &&
        previous && { correct: { square: previous.to, id: motion.id } }),
    },
  };

  const san = moves.slice(0, seen).map((move) => move.san);
  const detail: GameDetail = {
    id: 1,
    white: game.white,
    black: game.black,
    color: side === 'w' ? 'white' : 'black',
    analysed: false,
    start_fen: null,
    san,
    reviewed_at: null,
    review_marks: [],
    accuracy: null,
    deck_plies: [],
    plies: [],
  };
  const analyse =
    onAnalyse &&
    (() =>
      onAnalyse({
        key: `master:${game.score}`,
        san,
        ply,
        color: detail.color ?? 'white',
        game: detail,
      }));
  const step = (delta: -1 | 1) => study.jump(ply + delta);
  useReviewKeys({
    previous: () => step(-1),
    next: () => step(1),
    first: () => study.jump(0),
    flip: study.flip,
    back: saved.exit,
  });

  const words = coachWords();
  function coachWords() {
    if (other && next)
      return {
        title: `You chose ${other.san}`,
        body: `${master} played ${next.san}. Other moves may work too, so this is not graded.`,
      };
    if (!next)
      return {
        title: `${master} won`,
        body: 'Which idea could you use in your own games?',
      };
    if (key)
      return {
        title: `Key position ${points.indexOf(ply) + 1} of ${points.length}`,
        body: 'What would you play? Make your move, or show the one from the game.',
      };
    if (asking)
      return {
        title: 'Your move',
        body: `Find ${master}’s move on the board, or step forward to see it.`,
      };
    if (!previous)
      return {
        title: `Study ${master} as Black`,
        body: 'Step forward to see White’s first move.',
      };
    return {
      title: found ? 'You found it!' : `${master} played ${previous.san}`,
      body:
        game.points[ply - 1] ??
        'What is your opponent threatening? Step forward to see their move.',
    };
  }
  const list = { san, start_fen: null, analysed: false, plies: [] };
  const total = Math.ceil(moves.length / 2);
  const move = Math.min(Math.floor(ply / 2) + 1, total);
  // Phones and iPads give this room to the board.
  const about = (
    <Text style={styles.about} numberOfLines={1}>
      {`${game.opening} · ${game.event} ${game.date.slice(0, 4)}`}
    </Text>
  );
  return (
    <Screen preset="fixed" safeAreaEdges={Platform.OS === 'web' ? ['top'] : []}>
      <LessonFrame
        bars={
          <LessonHeader
            title={`${game.white} – ${game.black}`}
            onBack={saved.exit}
          />
        }
        coach={
          <>
            <CoachBubble {...words} evalText={`${move} / ${total}`} lines={2} />
            {wide && about}
          </>
        }
        board={board}
        orientation={orientation}
        bands={{
          ...playerBands(detail, line.fens, ply, orientation),
          optional: true,
        }}
        reserve={STRIP}
        below={
          san.length > 0 && (
            <MoveStepper
              game={list}
              current={ply}
              onSelect={study.jump}
              arrows={false}
            />
          )
        }
        compact={width < 600}
        actions={
          <ActionBar>
            <OptionsButton
              options={[
                {
                  icon: 'flip',
                  label: 'Flip board',
                  onPress: study.flip,
                },
                ...(analyse
                  ? [
                      {
                        icon: 'review' as const,
                        label: 'Analyse',
                        onPress: analyse,
                      },
                    ]
                  : []),
                {
                  icon: 'first',
                  label: 'Restart game',
                  disabled: !ply,
                  onPress: () => study.jump(0),
                },
                {
                  icon: 'list',
                  label: `Browse all ${library.length} games`,
                  onPress: onBrowse,
                },
              ]}
            />
            <ActionButton
              icon="previous"
              label="Back"
              accessibilityLabel="Previous move"
              shortcut="ArrowLeft"
              secondary
              disabled={!ply}
              onPress={() => step(-1)}
            />
            {next ? (
              <ActionButton
                icon="next"
                label={key && !other ? 'Show' : 'Next'}
                accessibilityLabel={key && !other ? 'Reveal move' : 'Next move'}
                shortcut="ArrowRight"
                primary
                onPress={() => step(1)}
              />
            ) : (
              <ActionButton
                icon="forward"
                label={saved.finish.short}
                accessibilityLabel={saved.finish.label}
                primary
                onPress={saved.finish.onPress}
              />
            )}
          </ActionBar>
        }
        side={
          wide
            ? {
                panel: (
                  <MoveTable game={list} current={ply} onSelect={study.jump} />
                ),
              }
            : undefined
        }
      />
    </Screen>
  );
}

/** The move list's height under the board. */
const STRIP = 48;

const useStyles = createStyles((theme) => ({
  library: { gap: theme.spacing.md },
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
