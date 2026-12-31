import { Chess } from 'chess.js';
import games from './master-games.json';

export type MasterGame = Omit<(typeof games)[number], 'points'> & {
  points: Record<string, string | undefined>;
};
export const library: readonly MasterGame[] = games;
export const openings = [...new Set(library.map((game) => game.opening))];
export function studySide(game: MasterGame) {
  return game.opening === 'London' ? 'w' : 'b';
}
export function dailyGame(date: Date) {
  // Count civil dates so daylight saving changes never skip a game.
  const day = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000,
  );
  // Independent rotations keep colors balanced even with unequal libraries.
  const turn = Math.floor(day / 2);
  const choices =
    day % 2 === 0 ? ['London'] : openings.filter((name) => name !== 'London');
  const opening = choices[turn % choices.length];
  const group = library.filter((game) => game.opening === opening);
  const game = group[Math.floor(turn / choices.length) % group.length];
  if (!game) throw new Error('Empty master study rotation');
  return game;
}
export function replay(game: MasterGame) {
  const chess = new Chess();
  const start = chess.fen();
  const moves = game.score
    .split(' ')
    .map((san) => chess.move(san, { strict: true }));
  return { moves, start, points: Object.keys(game.points).map(Number) };
}
