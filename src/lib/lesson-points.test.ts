import {
  breakdownRows,
  difficultyFor,
  landingSquare,
  PointsLedger,
  pointsFor,
  totalOf,
} from './lesson-points';

const puzzle = { kind: 'puzzle', outcome: 'clean' } as const;
const paid = (answer: Parameters<typeof pointsFor>[0]) =>
  totalOf(pointsFor(answer));

test('a first try pays by what was solved, help pays 20 and a miss nothing', () => {
  expect(paid({ ...puzzle, difficulty: 'standard' })).toBe(60);
  expect(paid({ ...puzzle, difficulty: 'hard' })).toBe(75);
  expect(paid({ ...puzzle, difficulty: 'extra' })).toBe(90);
  expect(paid({ kind: 'mistake', outcome: 'clean' })).toBe(75);
  expect(paid({ kind: 'question', outcome: 'clean' })).toBe(30);
  // Neither speed nor a run adds to an answer that was not a first try.
  expect(paid({ ...puzzle, outcome: 'helped', run: 6, seconds: 3 })).toBe(20);
  expect(paid({ ...puzzle, outcome: 'none', run: 6, seconds: 3 })).toBe(0);
});

test('the streak bonus grows by 5 from the second in a row and stops at 50', () => {
  expect(
    [0, 1, 2, 9, 10, 11, 40].map((run) => paid({ ...puzzle, run })),
  ).toEqual([60, 65, 70, 105, 110, 110, 110]);
});

test('only puzzles pay for speed, and only under 30 seconds', () => {
  expect(
    [9.9, 10, 19.9, 20, 29.9, 30].map((seconds) =>
      paid({ ...puzzle, seconds }),
    ),
  ).toEqual([75, 70, 70, 65, 65, 60]);
  expect(paid({ kind: 'mistake', outcome: 'clean', seconds: 1 })).toBe(75);
});

test('a puzzle is harder the closer it is to your level', () => {
  expect(difficultyFor(1160, 1400)).toBe('standard');
  expect(difficultyFor(1290, 1400)).toBe('hard');
  expect(difficultyFor(1400, 1400)).toBe('extra');
});

test('one award per position: a re-judged answer replaces its points instead of adding', () => {
  const ledger = new PointsLedger();
  const first = ledger.record('a', pointsFor(puzzle), 'e4');
  expect(first).toMatchObject({ base: 60, bonus: 0, square: 'e4' });
  ledger.record('b', pointsFor({ ...puzzle, run: 1 }));
  expect(ledger.total).toBe(125);
  // Judged assisted after all: 20 replaces 60.
  const helped = pointsFor({ ...puzzle, outcome: 'helped' });
  expect(ledger.record('a', helped)?.id).not.toBe(first?.id);
  expect(ledger.total).toBe(85);
  // The same verdict again shows nothing new, and nor does a miss.
  expect(ledger.record('a', helped)).toBeUndefined();
  expect(
    ledger.record('c', pointsFor({ ...puzzle, outcome: 'none' })),
  ).toBeUndefined();
  expect(ledger.total).toBe(85);
});

test('the shard takes off from the landing square of a played move only', () => {
  expect(landingSquare('e2e4')).toBe('e4');
  expect(landingSquare('e7e8q')).toBe('e8');
  expect(landingSquare('0000')).toBeUndefined();
  expect(landingSquare(undefined)).toBeUndefined();
});

test('the breakdown adds up to the total and skips empty rows', () => {
  const ledger = new PointsLedger();
  ledger.record('a', pointsFor({ ...puzzle, seconds: 8 }));
  ledger.record('b', pointsFor({ kind: 'mistake', outcome: 'clean', run: 1 }));
  ledger.record('c', pointsFor({ ...puzzle, outcome: 'helped' }));
  expect(breakdownRows(ledger.summary())).toEqual([
    { label: '2 first tries', value: '+135' },
    { label: '1 with help', value: '+20' },
    { label: 'Streak bonus', value: '+5' },
    { label: 'Speed bonus', value: '+15' },
  ]);
  expect(ledger.summary().total).toBe(175);
  expect(ledger.summary(true)).toMatchObject({ perfect: 50, total: 225 });
  // A later visit answered nothing, so it shows no points.
  expect(new PointsLedger().summary(true).total).toBe(0);
});
