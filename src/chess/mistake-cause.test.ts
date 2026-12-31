import { mistakeCause } from './mistake-cause';

// Expected sentences are the retained backend's for the same facts.
test('a back-rank mate names the trapped king', () => {
  expect(
    mistakeCause(
      '3r2k1/5ppp/8/8/8/7P/P4PP1/R5K1 w - - 0 1',
      'a1b1',
      'theirReply',
      { threats: [], refutation: { line: ['d8d1'], mate: -1 } },
    ),
  ).toBeNull();
  expect(
    mistakeCause(
      '3r2k1/5ppp/8/8/8/8/P4PPP/R5K1 w - - 0 1',
      'a1b1',
      'theirReply',
      { threats: [], refutation: { line: ['d8d1', 'b1d1'], mate: null } },
    ),
  ).toBeNull();
  expect(
    mistakeCause(
      '3r2k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1',
      'a2a3',
      'theirReply',
      { threats: [], refutation: { line: ['d8d1'], mate: -1 } },
    ),
  ).toMatchObject({
    cause_kind: 'backRank',
    cause_text:
      'Your king had no escape square off the back rank: Rd1# is mate.',
  });
});

test('leaving the guard of a piece names the piece it lost', () => {
  expect(
    mistakeCause('4k3/8/8/3r4/8/3N4/3K4/8 w - - 0 1', 'd2e2', 'theirReply', {
      threats: [],
      refutation: { line: ['d5h5'], mate: null },
    }),
  ).toBeNull();
  expect(
    mistakeCause('4k3/8/8/3r4/8/3N4/2K5/8 w - - 0 1', 'c2b2', 'theirReply', {
      threats: [],
      refutation: { line: ['d5d3'], mate: null },
    }),
  ).toMatchObject({
    cause_kind: 'loosePiece',
    cause_text:
      'Moving your king left your knight on d3 undefended, so Rxd3 takes it.',
  });
});

test('a threat that stood before the move is named with what it wins', () => {
  expect(
    mistakeCause('4k3/8/8/3r4/8/3N4/8/K6R w - - 0 1', 'h1h2', 'theirThreat', {
      threats: [{ uci: 'd5d3', line: ['d5d3'] }],
      refutation: { line: ['d5d3'], mate: null },
    }),
  ).toMatchObject({
    cause_kind: 'missedThreat',
    cause_text:
      "They were already threatening Rxd3 to win your knight. Your move didn't stop it.",
  });
});
