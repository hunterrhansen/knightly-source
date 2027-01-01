import type { PuzzleSettings } from './api/settings-contract';

/** What the puzzle settings mean: whose puzzles each place of a lesson asks
 * for, how hard the Lichess ones are, and the themes
 * and openings extra practice offers. */

/** What a place in a lesson is for. From your games: looking for threats, your
 * own mistakes, or "Your move". From Lichess: the post's idea, an earlier idea
 * with nothing said about it, or a tactic like one you just met. */
export type Job = 'look' | 'games' | 'move' | 'idea' | 'review' | 'like';
type Mix = PuzzleSettings['mix'];

const slots: Record<Mix, string> = {
  games: 'look games look games move look games look games move',
  mostly_games: 'look games idea look games move games look games like',
  balanced: 'look idea games idea review look idea games move like',
  mostly_lichess: 'idea look idea review idea idea games idea review like',
  lichess: 'idea idea review idea idea idea review idea idea idea',
};
const yours: Job[] = ['games', 'look', 'move'];

/** The jobs a place tries in order: its own, then the rest of its kind, then
 * the other kind, so a lesson is never cut short. */
export function jobsAt(mix: Mix, place: number): Job[] {
  const list = slots[mix].split(' ') as Job[];
  const job = list[place % list.length] ?? 'idea';
  const lichess: Job[] =
    job === 'idea' || job === 'like' ? ['idea', 'review'] : ['review', 'idea'];
  const rest = yours.includes(job)
    ? [...yours, ...lichess]
    : [...lichess, ...yours];
  return [job, ...rest.filter((other) => other !== job)];
}

/** How far below your level a Lichess puzzle is: you solve about 90%, 80%, 65%
 * and 50% of puzzles at these distances. */
export const easierBy: Record<PuzzleSettings['difficulty'], number> = {
  easier: 382,
  standard: 241,
  harder: 108,
  hardest: 0,
};

/** Themes extra practice can keep to: each has hundreds of puzzles in the
 * app, at every level (scripts/puzzle-library.mjs). */
export const puzzleThemes = [
  { value: 'fork', label: 'Forks' },
  { value: 'pin', label: 'Pins' },
  { value: 'skewer', label: 'Skewers' },
  { value: 'discoveredAttack', label: 'Discovered attacks' },
  { value: 'hangingPiece', label: 'Loose pieces' },
  { value: 'deflection', label: 'Deflection' },
  { value: 'sacrifice', label: 'Sacrifices' },
  { value: 'defensiveMove', label: 'Defending' },
  { value: 'mateIn1', label: 'Mate in 1' },
  { value: 'mateIn2', label: 'Mate in 2' },
  { value: 'mateIn3', label: 'Mate in 3' },
  { value: 'backRankMate', label: 'Back-rank mates' },
  { value: 'pawnEndgame', label: 'Pawn endings' },
  { value: 'rookEndgame', label: 'Rook endings' },
] as const;
/** Openings extra practice can keep to: the courses' ids, each
 * with 40 puzzles a level from the side it teaches (scripts/puzzle-openings.mjs). */
export const puzzleOpenings = [
  { value: 'london-white', label: 'London System' },
  { value: 'queens-gambit-white', label: "Queen's Gambit" },
  { value: 'italian-white', label: 'Italian Game' },
  { value: 'ruy-lopez-white', label: 'Ruy Lopez' },
  { value: 'e4-other-defenses-white', label: '1.e4 Other Defenses' },
  { value: 'kings-indian-black', label: "King's Indian Defense" },
  { value: 'pirc-black', label: 'Pirc Defense' },
  { value: 'modern-black', label: 'Modern Defense' },
  { value: 'accelerated-dragon-black', label: 'Accelerated Dragon' },
  { value: 'caro-kann-black', label: 'Caro-Kann Defense' },
  { value: 'french-black', label: 'French Defense' },
  { value: 'petrov-black', label: 'Petrov Defense' },
] as const;

export type PuzzleChoice = {
  value: string;
  label: string;
  /** The openings it keeps to; a theme has none. */
  openings?: string[];
};
/** What extra practice keeps to: a theme, or one or more openings joined by
 * commas. Undefined for anything else. */
export function puzzleChoice(value: unknown): PuzzleChoice | undefined {
  if (typeof value !== 'string') return;
  const theme = puzzleThemes.find((other) => other.value === value);
  if (theme) return theme;
  const asked = value.split(',');
  const found = puzzleOpenings.filter((other) => asked.includes(other.value));
  const [first] = found;
  if (!first || found.length !== asked.length) return;
  const openings = found.map((other) => other.value);
  return {
    value: openings.join(','),
    label: found.length > 1 ? 'Your openings' : first.label,
    openings,
  };
}
