import { Chess } from 'chess.js';
import { playUci } from '../../chess/move';
import { positionKey } from './analysis-session';

/** An engine line as players write it, "14. Qxb6" then "axb6 15. Be2 …".
 * It stops before a move from a position in `hidden`: that move would answer
 * a review find still to solve. */
export function lineText(
  fen: string,
  pv: readonly string[],
  hidden: ReadonlySet<string> = new Set(),
  longest = 10,
) {
  const board = new Chess(fen);
  const moves: string[] = [];
  try {
    for (const uci of pv.slice(0, longest)) {
      if (hidden.has(positionKey(board.fen()))) break;
      const number = board.moveNumber();
      const white = board.turn() === 'w';
      const { san } = playUci(board, uci);
      moves.push(
        white ? `${number}. ${san}` : moves.length ? san : `${number}… ${san}`,
      );
    }
  } catch {
    // A move that does not fit the position: show the line up to it.
  }
  const [first = '', ...rest] = moves;
  return { first, rest: rest.join(' ') };
}

/** A finished game on the board: how it ended and White's share. */
export function gameEnd(fen: string) {
  const board = new Chess(fen);
  if (board.isCheckmate()) {
    const whiteWon = board.turn() === 'b';
    return {
      label: 'Checkmate',
      white: whiteWon ? 100 : 0,
      evalText: whiteWon ? '1–0' : '0–1',
    };
  }
  if (board.isStalemate() || board.isInsufficientMaterial())
    return {
      label: board.isStalemate() ? 'Stalemate' : 'Draw',
      white: 50,
      evalText: '½–½',
    };
  return undefined;
}
