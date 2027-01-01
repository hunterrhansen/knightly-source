import type { ReactNode } from 'react';
import type {
  AccountSettings,
  PracticePace,
  PuzzleSettings,
} from '../../lib/api/settings-contract';
export type SettingsPanelsProps = {
  section?: string;
  settings: AccountSettings;
  busy?: boolean;
  message?: string;
  onAnalysis?: (nodes: number) => void;
  onPace?: (pace: PracticePace) => void;
  onPuzzles?: (puzzles: Partial<PuzzleSettings>) => void;
  onSync?: () => void;
  onRemove?: (source: string, handle: string) => void;
  onExport?: () => void;
  connectionForm?: ReactNode;
  /** Puzzles solved on Chess.com and Lichess, under the linked accounts. */
  puzzleCounts?: ReactNode;
  preview?: boolean;
  onDeleteAccount?: () => void;
  /** Why the account cannot be deleted here, when it cannot. */
  deleteUnavailable?: string;
  onRetry?: () => void;
};
