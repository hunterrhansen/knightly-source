import type { MoveAttempt } from '../../chess/board';
import {
  addLine,
  deleteFrom,
  gamePath,
  gameTree,
  isMove,
  type LinePath,
  type LineTree,
  lineEnd,
  nodeAt,
  nodesAlong,
  pathKey,
} from '../../chess/line-tree';
import { uciOf } from '../../chess/move';
import type { AnalysisStart } from '../../lib/analysis-start';

export type AnalysisState = {
  start: AnalysisStart;
  /** The main line first at every position, then the lines you tried. */
  tree: LineTree;
  path: LinePath;
  /** Where Start returns: the position analysis was opened at. */
  opened: LinePath;
  flipped: boolean;
  /** Plies of the review finds still to answer. */
  finds: readonly number[];
  /** The last one-move step, animated on the board. */
  motion?: { from: LinePath; to: LinePath; id: string; played?: boolean };
};

/** A position whatever path led to it: pieces, turn, castling, en passant. */
export const positionKey = (fen: string) =>
  fen.split(' ').slice(0, 4).join(' ');
/** The positions whose best move would answer a review find. */
export function hiddenPositions({ tree, finds }: AnalysisState) {
  return new Set(
    finds.map((ply) =>
      positionKey(nodeAt(tree, gamePath(tree, ply - 1))?.fen ?? tree.fen),
    ),
  );
}
/** The position of an unsolved find that the shown path stops at or leaves
 * the game from, where the engine would give its answer away. */
export function hiddenAt(state: AnalysisState) {
  const hidden = hiddenPositions(state);
  if (!hidden.size) return undefined;
  const nodes = [state.tree, ...nodesAlong(state.tree, state.path)];
  return nodes
    .map((node, i) => ({ key: positionKey(node.fen), next: nodes[i + 1] }))
    .find(
      ({ key, next }) =>
        hidden.has(key) && !(next && isMove(next) && next.source === 'game'),
    )?.key;
}
export const positionId = ({ start, path }: AnalysisState) =>
  `analysis:${start.key}:${pathKey(path)}`;

/** One puzzle's or game's analysis: a tree of moves kept in memory. It has no
 * way to save, so nothing here can change a grade, points or progress. */
export class AnalysisSession {
  private listeners = new Set<() => void>();
  private revision = 0;
  private state: AnalysisState;
  constructor(start: AnalysisStart) {
    this.state = this.opening(start);
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private set(patch: Partial<AnalysisState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  private opening(start: AnalysisStart, kept?: LineTree): AnalysisState {
    const tree = kept ?? gameTree(start.startFen, start.san);
    const opened = gamePath(tree, start.ply);
    return {
      start,
      tree,
      path: opened,
      opened,
      flipped: false,
      finds: start.finds?.unsolved() ?? [],
    };
  }
  /** Opened again: at the new position, with the lines tried before. */
  reopen = (start: AnalysisStart) => {
    const before = this.state.start;
    const same =
      before.startFen === start.startFen &&
      before.san.join(' ') === start.san.join(' ');
    this.set({
      motion: undefined,
      ...this.opening(start, same ? this.state.tree : undefined),
    });
  };
  private move(to: LinePath, tree = this.state.tree, played = false) {
    const from = this.state.path;
    this.set({
      tree,
      path: to,
      motion: {
        from,
        to,
        id: `analysis-step:${this.state.start.key}:${++this.revision}`,
        played,
      },
    });
  }
  private add(uci: string, played: boolean) {
    const { tree, path } = this.state;
    // A find still to answer takes no moves until its answer is shown.
    if (hiddenAt(this.state)) return;
    const added = addLine(tree, path, [uci], 'user');
    if (added) this.move(added.path, added.tree, played);
  }
  /** A move on the board for either side: along a line that has it, or a
   * new side line. A move from a position the board has left is ignored. */
  play = (attempt: MoveAttempt) => {
    if (attempt.positionId === positionId(this.state))
      this.add(uciOf(attempt), true);
  };
  /** An engine line's first move, tapped. */
  playBest = (uci: string) => this.add(uci, false);
  /** Back a move, or on along the line's first continuation. */
  step = (delta: -1 | 1) => {
    const { tree, path } = this.state;
    const next = nodeAt(tree, path)?.children[0]?.uci;
    if (delta < 0 && path.length) this.move(path.slice(0, -1));
    else if (delta > 0 && next) this.move([...path, next]);
  };
  open = (path: LinePath) => {
    if (nodeAt(this.state.tree, path)) this.move(path);
  };
  toStart = () => this.open(this.state.opened);
  toEnd = () => this.open(lineEnd(this.state.tree, this.state.path));
  flip = () => this.set({ flipped: !this.state.flipped });
  /** Delete from here: a side line's move and everything after it. */
  remove = (path: LinePath) => {
    const tree = deleteFrom(this.state.tree, path);
    if (tree === this.state.tree) return;
    this.set({
      tree,
      motion: undefined,
      ...(nodeAt(tree, this.state.path) ? {} : { path: path.slice(0, -1) }),
    });
  };
  /** Shows a find's answer, which then counts as helped. */
  reveal = () => {
    const key = hiddenAt(this.state);
    const { tree, finds, start } = this.state;
    if (!key) return;
    this.set({
      finds: finds.filter((ply) => {
        const fen = nodeAt(tree, gamePath(tree, ply - 1))?.fen ?? tree.fen;
        return positionKey(fen) !== key || !start.finds?.seen(ply);
      }),
    });
  };
}
