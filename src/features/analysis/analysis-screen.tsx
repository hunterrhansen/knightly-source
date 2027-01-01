import { Redirect } from 'expo-router';
import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  Platform,
  Pressable,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  gamePath,
  gamePlies,
  type LinePath,
  type LineTree,
  nodeAt,
  nodesAlong,
  pathKey,
} from '../../chess/line-tree';
import { type AnalysisStart, analysisStart } from '../../lib/analysis-start';
import { useSessionScope } from '../../lib/auth/session-boundary';
import type { SessionScope } from '../../lib/auth/session-scope';
import type { EngineLine } from '../../lib/engine/stockfish';
import { usePreferences } from '../../theme/preferences';
import { columnMax } from '../../theme/tablet';
import { createStyles, useTheme } from '../../theme/theme';
import { tokens } from '../../theme/tokens';
import { useTextBlock } from '../../theme/use-text-block';
import {
  ActionBar,
  ActionButton,
  Button,
  IconButton,
  LessonFrame,
  LessonHeader,
  Screen,
  useLessonStyles,
  useWideLesson,
} from '../../ui';
import {
  barFor,
  DeleteLine,
  EvalBar,
  fromWhite,
  type LineActions,
  LineStrip,
  MoveStepper,
  MoveTable,
  moveLabel,
  playerBands,
  treeBoard,
  useLineEval,
  useReviewKeys,
  withBestArrow,
} from '../review/review-api';
import {
  AnalysisSession,
  hiddenAt,
  hiddenPositions,
  positionId,
} from './analysis-session';
import { gameEnd, lineText } from './engine-text';

/** The engine's top lines shown, each one row. */
const LINES = 3;
const STRIP = 48;

/** A free board on a puzzle or game: moves for both sides, side lines and the
 * device engine's evaluation. Nothing here is graded or saved. */
export function AnalysisLayout({
  session,
  onExit,
}: {
  session: AnalysisSession;
  onExit: () => void;
}) {
  const styles = useStyles();
  const lesson = useLessonStyles();
  const insets = useSafeAreaInsets();
  const text = useTextBlock();
  const wide = useWideLesson();
  const { width, fontScale } = useWindowDimensions();
  const state = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );
  const { start, tree, path } = state;
  const { preferences, set } = usePreferences();
  const on = preferences.analysisEngine === 'on';
  const fen = nodeAt(tree, path)?.fen ?? tree.fen;
  const end = useMemo(() => gameEnd(fen), [fen]);
  const hidden = hiddenAt(state) !== undefined;
  const engine = useLineEval(
    tree,
    on && !end && !hidden ? path : undefined,
    LINES,
  );
  const ready = engine.status === 'ready' ? engine : undefined;
  const bar = end ?? (on && !hidden ? barFor(engine) : undefined);
  const orientation =
    (start.color === 'black') !== state.flipped
      ? ('b' as const)
      : ('w' as const);

  const ply = gamePlies(tree, path);
  const inLine = ply < path.length;
  const atStart = pathKey(path) === pathKey(state.opened);
  const hasNext = !!nodeAt(tree, path)?.children.length;
  useReviewKeys({
    previous: () => session.step(-1),
    next: () => session.step(1),
    first: session.toStart,
    last: session.toEnd,
    flip: session.flip,
    back: onExit,
  });

  const shown = treeBoard({
    id: positionId(state),
    tree,
    path,
    motion: state.motion,
    orientation,
    play: hidden ? undefined : session.play,
  });
  const board =
    preferences.bestMove === 'on'
      ? withBestArrow(shown, ready?.best, 'analysis')
      : shown;

  const note = end
    ? end.label
    : hidden
      ? 'Engine hidden'
      : !on
        ? 'Engine is off'
        : ready
          ? `Depth ${ready.depth}`
          : engine.status === 'unavailable'
            ? 'No engine on this device'
            : 'Thinking…';
  const noteText = (
    <Text style={styles.note} numberOfLines={1}>
      {note}
    </Text>
  );
  const rowHeight = Math.max(44, text.height(16, 1) + 12);
  const lines = hidden ? (
    <View style={[styles.card, styles.hidden]}>
      <Text style={styles.hiddenText}>
        You have not solved this move in your review yet.
      </Text>
      <Button variant="secondary" onPress={session.reveal}>
        Show it · counts as with help
      </Button>
    </View>
  ) : on && !end && engine.status !== 'unavailable' ? (
    <EngineLines
      fen={fen}
      lines={ready?.lines ?? []}
      hidden={hiddenPositions(state)}
      rowHeight={rowHeight}
      onPlay={session.playBest}
    />
  ) : on && end && !wide ? (
    // The game is over here: the strip under the lines stays where it was.
    <View style={{ height: rowHeight * LINES }} />
  ) : undefined;

  const moves = useMoves(session, tree, path, start, inLine ? undefined : ply);
  const game = start.game;
  const bands =
    wide && game
      ? playerBands(
          game,
          [
            tree.fen,
            ...nodesAlong(tree, gamePath(tree, ply)).map((n) => n.fen),
          ],
          ply,
          orientation,
          fen,
        )
      : undefined;
  const header = (
    <>
      <LessonHeader title="Analysis" hidden />
      <View style={[styles.header, !wide && styles.headerInset]}>
        <IconButton
          icon="back"
          accessibilityLabel="Back"
          shortcut="Escape"
          onPress={onExit}
        />
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
          Analysis
        </Text>
        <EngineSwitch
          on={on}
          onChange={(value) => set({ analysisEngine: value ? 'on' : 'off' })}
        />
      </View>
    </>
  );
  return (
    <Screen preset="fixed" safeAreaEdges={Platform.OS === 'web' ? ['top'] : []}>
      <View
        style={[
          lesson.fill,
          Platform.OS !== 'web' && { paddingTop: insets.top },
        ]}
      >
        <LessonFrame
          bars={header}
          coach={
            wide ? (
              <>
                {noteText}
                {lines}
              </>
            ) : (
              <View style={[styles.evalRow, { minHeight: text.height(14, 1) }]}>
                {bar && (
                  <View style={lesson.fill}>
                    <EvalBar {...bar} />
                  </View>
                )}
                {noteText}
              </View>
            )
          }
          board={board}
          orientation={orientation}
          bands={bands}
          reserve={rowHeight * LINES + STRIP + 20}
          below={
            <>
              {lines}
              {moves.strip}
            </>
          }
          compact={width < 600}
          actions={
            <ActionBar>
              <ActionButton
                icon="first"
                label="Start"
                accessibilityLabel="Back to where analysis started"
                shortcut="ArrowUp Home"
                disabled={atStart}
                onPress={session.toStart}
              />
              <ActionButton
                icon="flip"
                label="Flip"
                accessibilityLabel="Flip board"
                shortcut="F"
                onPress={session.flip}
              />
              <ActionButton
                icon="previous"
                label="Back"
                accessibilityLabel="Previous move"
                shortcut="ArrowLeft"
                disabled={!path.length}
                onPress={() => session.step(-1)}
              />
              <ActionButton
                icon="next"
                // The longer word spills out at large text or on a tiny screen.
                label={width / fontScale < 360 ? 'Next' : 'Forward'}
                accessibilityLabel="Next move"
                shortcut="ArrowRight"
                primary
                disabled={!hasNext}
                onPress={() => session.step(1)}
              />
            </ActionBar>
          }
          side={
            wide
              ? {
                  beside: (
                    <EvalBar
                      orientation="vertical"
                      whiteOnTop={orientation === 'b'}
                      {...(bar ?? { white: 50, evalText: '' })}
                    />
                  ),
                  panel: moves.table,
                }
              : undefined
          }
        />
      </View>
    </Screen>
  );
}

/** The moves under the board (the strip) or in the wide panel (the table),
 * with Delete from here confirmed in the strip's place. */
function useMoves(
  session: AnalysisSession,
  tree: LineTree,
  path: LinePath,
  start: AnalysisStart,
  /** The main line's move on the board; none on a side line. */
  at: number | undefined,
) {
  const styles = useStyles();
  const [deleting, setDeleting] = useState<LinePath>();
  const list = {
    san: [...start.san],
    start_fen: tree.fen,
    analysed: start.game?.analysed ?? false,
    plies: start.game?.plies ?? [],
  };
  const ply = gamePlies(tree, path);
  const actions: LineActions = {
    tree,
    path: at === undefined ? path : undefined,
    onOpen: (to) => {
      setDeleting(undefined);
      session.open(to);
    },
    onDelete: setDeleting,
  };
  const select = (index: number) => actions.onOpen(gamePath(tree, index));
  const confirm = deleting && nodeAt(tree, deleting) && (
    <DeleteLine
      label={moveLabel(tree, deleting)}
      onCancel={() => setDeleting(undefined)}
      onDelete={() => {
        setDeleting(undefined);
        session.remove(deleting);
      }}
    />
  );
  const empty = !tree.children.length && (
    <Text style={styles.empty}>Play a move for either side.</Text>
  );
  return {
    strip:
      confirm ||
      empty ||
      (at === undefined ? (
        <LineStrip tree={tree} path={path} start={ply} actions={actions} />
      ) : (
        <MoveStepper
          game={list}
          current={at}
          onSelect={select}
          lines={actions}
          arrows={false}
        />
      )),
    table: (
      <>
        {confirm}
        {empty || (
          <MoveTable
            game={list}
            current={ply}
            onSelect={select}
            lines={actions}
          />
        )}
      </>
    ),
  };
}

/** The engine's top moves, best first: a tap plays the line's first move.
 * Every row holds its place while the engine starts. */
function EngineLines({
  fen,
  lines,
  hidden,
  rowHeight,
  onPlay,
}: {
  fen: string;
  lines: readonly EngineLine[];
  hidden: ReadonlySet<string>;
  rowHeight: number;
  onPlay: (uci: string) => void;
}) {
  const styles = useStyles();
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  return (
    <View style={styles.card}>
      {Array.from({ length: LINES }, (_, i) => {
        const line = lines[i];
        const uci = line?.pv[0];
        const key = `line-${i + 1}`;
        const row = [
          styles.line,
          i > 0 && styles.divided,
          { height: rowHeight },
        ];
        if (!line || !uci) return <View key={key} style={row} />;
        const { text, white } = fromWhite(line, turn, true);
        const { first, rest } = lineText(fen, line.pv, hidden);
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={`Engine line ${i + 1}, ${text}: ${first} ${rest}`}
            accessibilityHint={`Plays ${first}`}
            onPress={() => onPlay(uci)}
            style={({ pressed }) => [...row, pressed && styles.pressed]}
          >
            <Text
              style={[styles.score, white >= 50 ? styles.white : styles.black]}
            >
              {text}
            </Text>
            <Text style={styles.moves} numberOfLines={1}>
              <Text style={styles.first}>{first}</Text> {rest}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function EngineSwitch({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const styles = useStyles();
  const { theme } = useTheme();
  return (
    <View style={styles.switch}>
      {/* The switch itself is named, so the word is not read twice. */}
      <Text style={styles.switchLabel} aria-hidden>
        Engine
      </Text>
      <Switch
        accessibilityLabel="Engine"
        value={on}
        onValueChange={onChange}
        trackColor={{ false: theme.colors.line, true: theme.colors.brand }}
        thumbColor="#ffffff"
        {...(Platform.OS === 'web' && { activeThumbColor: '#ffffff' })}
      />
    </View>
  );
}

// One per account, puzzle and game, so the lines you tried are still there
// when you come back, until the app closes.
const sessions = new WeakMap<SessionScope, Map<string, AnalysisSession>>();
function sessionFor(scope: SessionScope, start: AnalysisStart) {
  const kept = sessions.get(scope) ?? new Map<string, AnalysisSession>();
  sessions.set(scope, kept);
  const session = kept.get(start.key);
  if (session) session.reopen(start);
  const shown = session ?? new AnalysisSession(start);
  kept.set(start.key, shown);
  return shown;
}

export function AnalysisScreen({ onExit }: { onExit: () => void }) {
  const { scope } = useSessionScope();
  const [session] = useState(() => {
    const start = analysisStart(scope);
    return start && sessionFor(scope, start);
  });
  // A reload forgets what was open (nothing here is saved).
  if (!session) return <Redirect href="/" />;
  return <AnalysisLayout session={session} onExit={onExit} />;
}

const useStyles = createStyles((theme) => ({
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    paddingLeft: theme.spacing.xs,
    paddingRight: theme.spacing.md,
  },
  headerInset: {
    width: '100%',
    maxWidth: columnMax(640),
    alignSelf: 'center',
  },
  title: {
    flex: 1,
    color: theme.colors.ink,
    ...theme.typography.heading,
    fontSize: theme.typography.size.body + 2,
  },
  switch: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  switchLabel: {
    color: theme.colors.ink,
    ...theme.typography.bold,
    fontSize: theme.typography.size.small,
  },
  evalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  note: {
    color: theme.colors.inkMuted,
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
    fontVariant: ['tabular-nums'],
  },
  empty: {
    minHeight: STRIP,
    paddingVertical: theme.spacing.md,
    color: theme.colors.inkMuted,
    ...theme.typography.body,
    fontSize: theme.typography.size.body,
  },
  card: {
    borderRadius: theme.radius.panel,
    backgroundColor: theme.colors.surfaceMuted,
    overflow: 'hidden',
  },
  hidden: { gap: theme.spacing.sm, padding: theme.spacing.md },
  hiddenText: {
    color: theme.colors.ink,
    ...theme.typography.body,
    fontSize: theme.typography.size.body,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm + 2,
  },
  divided: { borderTopWidth: 1, borderTopColor: theme.colors.line },
  pressed: { backgroundColor: theme.colors.line },
  score: {
    minWidth: 56,
    overflow: 'hidden',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    textAlign: 'center',
    ...theme.typography.bold,
    fontSize: theme.typography.size.small,
    fontVariant: ['tabular-nums'],
  },
  white: {
    backgroundColor: tokens.evaluation.white,
    color: tokens.evaluation.onWhite,
  },
  black: {
    backgroundColor: tokens.evaluation.black,
    color: tokens.evaluation.onBlack,
  },
  moves: {
    flex: 1,
    color: theme.colors.inkMuted,
    ...theme.typography.body,
    fontSize: theme.typography.size.body,
  },
  first: { color: theme.colors.ink, ...theme.typography.bold },
}));
