/** Names for the backend's tactic patterns (`patterns.py`). */
export const tacticNames: Record<string, string> = {
  hangingPiece: 'Loose pieces',
  fork: 'Forks',
  pin: 'Pins',
  skewer: 'Skewers',
  discoveredAttack: 'Discovered attacks',
  backRankMate: 'Back rank',
  mate: 'Mates',
  other: 'No clear tactic',
};

/** Whose tactic a mistake is named for: one you had, which the solution plays,
 * or one your move gave the opponent, which the solution avoids. */
export type TacticSide = 'missed' | 'allowed';
const one: Record<string, string> = {
  hangingPiece: 'a loose piece',
  fork: 'a fork',
  pin: 'a pin',
  skewer: 'a skewer',
  discoveredAttack: 'a discovered attack',
  trappedPiece: 'a trapped piece',
  backRankMate: 'a back-rank mate',
  smotheredMate: 'a smothered mate',
  mate: 'mate',
  promotion: 'a promotion',
  enPassant: 'en passant',
  advancedPawn: 'an advanced pawn',
};
/** What a mistake came down to: "Missed a fork", "Allowed a fork". */
export function mistakeName(pattern?: string | null, side?: TacticSide | null) {
  const tactic = one[pattern ?? ''];
  if (!tactic || !side) return;
  if (side === 'missed') return `Missed ${tactic}`;
  return pattern === 'hangingPiece'
    ? 'Left a piece loose'
    : `Allowed ${tactic}`;
}
