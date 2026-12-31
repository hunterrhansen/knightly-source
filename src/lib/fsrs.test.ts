import { type Memory, type Rating, schedule } from './fsrs';

// Recorded from py-fsrs 6.3.2, the backend's scheduler, with fuzz off:
// [rating, days since the last review, stability, difficulty, next interval].
type Row = [Rating, number, number, number, number];
const recorded: Row[][] = [
  [
    ['easy', 0, 8.2956, 1.0, 8],
    ['good', 8, 38.90515, 1.0, 39],
    ['good', 30, 132.974699, 1.0, 133],
    ['again', 120, 4.538448, 7.02699, 5],
    ['good', 1, 6.719142, 7.015191, 7],
    ['easy', 3, 17.233983, 6.003035, 17],
  ],
  [
    ['again', 0, 0.212, 6.4133, 1],
    ['again', 1, 0.100886, 8.806304, 1],
    ['good', 1, 0.683207, 8.792727, 1],
    ['good', 2, 2.373095, 8.779162, 2],
    ['easy', 10, 13.162375, 8.356443, 13],
  ],
  [
    ['good', 0, 2.3065, 2.118104, 2],
    ['good', 0, 2.3065, 2.111214, 2],
    ['hard', 2, 7.517359, 4.748285, 8],
    ['again', 0, 2.337211, 8.259025, 2],
    ['good', 400, 22.046882, 8.245995, 22],
  ],
];

test('schedules match the backend scheduler', () => {
  for (const reviews of recorded) {
    let memory: Memory | undefined;
    let time = Date.UTC(2026, 0, 1);
    for (const [rating, elapsed, stability, difficulty, days] of reviews) {
      time += elapsed * 86_400_000;
      const next = schedule(memory, rating, new Date(time), null);
      memory = next.memory;
      expect(memory.stability).toBeCloseTo(stability, 4);
      expect(memory.difficulty).toBeCloseTo(difficulty, 4);
      expect(next.days).toBe(days);
    }
  }
});

test('spreading keeps a long interval near its length', () => {
  const memory = {
    stability: 38.90515,
    difficulty: 1,
    reviewedAt: new Date(Date.UTC(2026, 0, 1)).toISOString(),
  };
  const at = (draw: number) =>
    schedule(memory, 'good', new Date(Date.UTC(2026, 0, 31)), () => draw).days;
  expect(at(0)).toBeLessThan(133);
  expect(at(0.999)).toBeGreaterThan(133);
  expect(at(0.999) - at(0)).toBeLessThan(25);
});
