const CLAMP_CP = 1000;
const LICHESS_K = 0.00368208;

/** Lichess's win% curve, 0–100, for whoever `cp` is relative to. */
export function winPct(cp: number): number {
  const clamped = Math.max(-CLAMP_CP, Math.min(CLAMP_CP, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-LICHESS_K * clamped)) - 1);
}
