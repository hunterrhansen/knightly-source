import { puzzleAnalysis } from './practice-analysis';
import type { PracticeState } from './practice-session';

const position = {
  game_id: 7,
  ply: 9,
  fen_before: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
  color: 'white',
};
const at = (
  phase: PracticeState['phase'],
  kind: 'card' | 'question' | 'puzzle',
) =>
  puzzleAnalysis({
    phase,
    exercise: {
      item: { ...position, id: 'abc', kind },
      line: { uci: ['e1e8'], san: ['Re8#'], fens: [] },
    } as unknown as PracticeState['exercise'],
  });

test('a position opens for analysis only once it is answered or its solution shown', () => {
  for (const kind of ['card', 'puzzle'] as const) {
    for (const phase of [
      'threat',
      'threat-shown',
      'ready',
      'pending',
      'replying',
      'refuting',
      'wrong',
      'revealing',
      'uncertain',
    ] as const)
      expect(at(phase, kind)).toBeUndefined();
    expect(at('answered', kind)).toMatchObject({
      startFen: position.fen_before,
      san: ['Re8#'],
      ply: 0,
    });
  }
});

test('a threat question on its own opens once answered', () => {
  expect(at('threat', 'question')).toBeUndefined();
  expect(at('threat-shown', 'question')).toBeDefined();
});
