import type { PuzzleSettings } from '../../lib/api/settings-contract';

type Choices<K extends keyof PuzzleSettings> = {
  value: PuzzleSettings[K];
  label: string;
}[];
// Out of ten, as src/lib/puzzle-settings.ts lays out a lesson.
export const puzzleMixOptions: Choices<'mix'> = [
  { value: 'games', label: 'Only my games' },
  { value: 'mostly_games', label: 'Mostly my games · 8 of 10' },
  { value: 'balanced', label: 'Balanced · 5 of 10' },
  { value: 'mostly_lichess', label: 'Mostly Lichess · 8 of 10' },
  { value: 'lichess', label: 'Only Lichess' },
];
export const puzzleMixFooter =
  'If one kind runs out, the other fills in. Only my games mostly pauses the course, which teaches with Lichess puzzles. Only Lichess leaves reviews of your own mistakes waiting.';

export const puzzleDifficultyOptions: Choices<'difficulty'> = [
  { value: 'easier', label: 'Easier · you solve about 90%' },
  { value: 'standard', label: 'Standard · about 80%' },
  { value: 'harder', label: 'Harder · about 65%' },
  { value: 'hardest', label: 'Hardest · about 50%' },
];
export const puzzleDifficultyFooter =
  'This changes only Lichess puzzles. Positions from your games have no rating.';
