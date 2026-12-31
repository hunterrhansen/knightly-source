import type { CauseFacts } from '../chess/mistake-cause';
import type { CardFeedback } from './api/practice-contract';

type Side = 'white' | 'black';
export type SavedMove = {
  ply: number;
  move_number?: number;
  color: Side;
  is_user?: boolean;
  san: string;
  uci: string;
  best_san?: string;
  best_uci?: string;
  best_line?: string;
  reply_line?: string;
  eval_before?: number;
  eval_after?: number;
  eval_second?: number;
  mate_before?: number;
  mate_after?: number;
  win_pct_before?: number;
  win_pct_after?: number;
  classification?: string;
  accuracy?: number;
  phase?: string;
  clock_left?: number;
  pattern?: string;
  layer?: string;
  time_trouble?: boolean;
  cause_facts?: CauseFacts | null;
  /** The tactic the engine's move played, and whether yours did too. */
  chance_motif?: string;
  chance_found?: boolean;
  /** Prepared practice: the solution line, and a grade for each first move. */
  practice_line?: { fen: string; moves: string[] };
  practice_grades?: { fen: string } & CardFeedback;
};
/** A `game` record: absent fields were empty in the old database. */
export type SavedGame = {
  source: string;
  source_id: string;
  account?: string;
  url?: string;
  played_at?: string;
  speed?: string;
  rated?: boolean;
  time_control?: string;
  white: string;
  black: string;
  white_elo?: number;
  black_elo?: number;
  user_color?: Side;
  user_outcome?: string;
  user_accuracy?: number;
  opponent_accuracy?: number;
  user_rating?: number;
  opponent?: string;
  opponent_rating?: number;
  result?: string;
  termination?: string;
  variant?: string;
  eco?: string;
  opening?: string;
  start_fen?: string;
  ply_count?: number;
  moves_san?: string;
  /** The game as its site gave it: the PGN, and the rest as JSON. */
  pgn?: string;
  raw?: string;
  imported_at?: string;
  moves?: SavedMove[];
  lines?: { ply: number; depth: number; data: string }[];
  analysis?: {
    user_accuracy?: number;
    opponent_accuracy?: number;
    engine?: string;
    nodes?: number;
    depth?: number;
  };
};
