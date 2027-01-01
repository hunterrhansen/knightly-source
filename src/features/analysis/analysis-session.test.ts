import { nodesAlong } from '../../chess/line-tree';
import type { AnalysisStart } from '../../lib/analysis-start';
import {
  AnalysisSession,
  hiddenAt,
  hiddenPositions,
  positionId,
} from './analysis-session';
import { lineText } from './engine-text';

const start: AnalysisStart = {
  key: 'game:7',
  san: ['e4', 'e5', 'Nf3', 'Nc6'],
  ply: 2,
  color: 'white',
};
const shown = (session: AnalysisSession) =>
  nodesAlong(session.getSnapshot().tree, session.getSnapshot().path)
    .map((n) => n.san)
    .join(' ');
const play = (session: AnalysisSession, from: string, to: string) =>
  session.play({
    from: from as 'e2',
    to: to as 'e4',
    positionId: positionId(session.getSnapshot()),
    attemptId: 'one',
    source: 'activation',
  });

test('moves for both sides branch off, and the game stays the main line', () => {
  const session = new AnalysisSession(start);
  play(session, 'f1', 'c4');
  play(session, 'g8', 'f6');
  expect(shown(session)).toBe('e4 e5 Bc4 Nf6');
  session.toStart();
  expect(shown(session)).toBe('e4 e5');
  session.step(1);
  session.step(1);
  session.step(1);
  expect(shown(session)).toBe('e4 e5 Nf3 Nc6');
});

test('coming back opens at the new position and keeps the lines tried', () => {
  const session = new AnalysisSession(start);
  play(session, 'f1', 'c4');
  session.reopen({ ...start, ply: 3 });
  expect(shown(session)).toBe('e4 e5 Nf3');
  session.open(['e2e4', 'e7e5', 'f1c4']);
  expect(shown(session)).toBe('e4 e5 Bc4');
});

test('a move from a position the board has left is ignored', () => {
  const session = new AnalysisSession(start);
  const old = positionId(session.getSnapshot());
  session.step(1);
  session.play({
    from: 'f1',
    to: 'c4',
    positionId: old,
    attemptId: 'late',
    source: 'activation',
  });
  expect(shown(session)).toBe('e4 e5 Nf3');
});

test('deleting a line goes back to where it left; game moves cannot be deleted', () => {
  const session = new AnalysisSession(start);
  play(session, 'f1', 'c4');
  play(session, 'g8', 'f6');
  session.remove(['e2e4', 'e7e5', 'f1c4']);
  expect(shown(session)).toBe('e4 e5');
  session.remove(['e2e4']);
  session.toEnd();
  expect(shown(session)).toBe('e4 e5 Nf3 Nc6');
});

test('a review find still to answer gives nothing away until it is shown, which counts as helped', () => {
  const seen = jest.fn(() => true);
  const session = new AnalysisSession({
    ...start,
    ply: 1,
    finds: { unsolved: () => [3], seen },
  });
  // The position before: the engine may run, but its line stops at the find.
  const before = session.getSnapshot();
  expect(hiddenAt(before)).toBeUndefined();
  const fen = nodesAlong(before.tree, before.path).at(-1)?.fen ?? '';
  expect(
    lineText(fen, ['e7e5', 'g1f3', 'b8c6'], hiddenPositions(before)),
  ).toEqual({ first: '1… e5', rest: '' });
  // The find's own position: no engine and no moves.
  session.step(1);
  expect(hiddenAt(session.getSnapshot())).toBeDefined();
  play(session, 'f1', 'c4');
  expect(shown(session)).toBe('e4 e5');
  expect(seen).not.toHaveBeenCalled();
  session.reveal();
  expect(seen).toHaveBeenCalledWith(3);
  expect(hiddenAt(session.getSnapshot())).toBeUndefined();
  play(session, 'f1', 'c4');
  expect(shown(session)).toBe('e4 e5 Bc4');
});

test('an answer that cannot be marked as helped yet stays hidden', () => {
  const session = new AnalysisSession({
    ...start,
    finds: { unsolved: () => [3], seen: () => false },
  });
  session.reveal();
  expect(hiddenAt(session.getSnapshot())).toBeDefined();
});
