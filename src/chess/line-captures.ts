import type { Chess, Color, Move, PieceSymbol } from 'chess.js';
import { playUci } from './move';

export const pieceValues: Readonly<Record<PieceSymbol, number>> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

/** Plays a UCI move, or returns undefined when it isn't legal. */
export function tryUci(board: Chess, uci: string): Move | undefined {
  try {
    return playUci(board, uci);
  } catch {
    return undefined;
  }
}

export type Captures = {
  gained: Record<Color, number>;
  taken: Record<Color, PieceSymbol[]>;
};

/** Plays `line` on `board` until an illegal move and tallies what each side
 * takes; a promotion counts as the piece gained. It goes past `limit` while
 * captures keep trading, so a recapture is never cut off. */
export function captures(
  board: Chess,
  line: readonly string[],
  limit: number,
): Captures {
  const gained = { w: 0, b: 0 };
  const taken: Captures['taken'] = { w: [], b: [] };
  let traded = false;
  for (const [index, uci] of line.entries()) {
    const move = tryUci(board, uci);
    if (!move) break;
    if (index >= limit && !(move.captured && traded)) break;
    if (move.captured) {
      gained[move.color] += pieceValues[move.captured];
      taken[move.color].push(move.captured);
    }
    if (move.promotion)
      gained[move.color] += pieceValues[move.promotion] - pieceValues.p;
    traded = !!move.captured;
  }
  return { gained, taken };
}
