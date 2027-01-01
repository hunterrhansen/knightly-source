import { z } from 'zod';
import { linkedAccountSchema } from './import-contract';
import { meSchema } from './response-schemas';
import { puzzleSitesSchema } from './site-puzzles-contract';

const count = z.number().int().nonnegative();
const practicePaceSchema = z.enum(['light', 'standard', 'intense']);
export type PracticePace = z.infer<typeof practicePaceSchema>;
/** Which puzzles practice asks. A choice this version does not know, saved by
 * a newer one on another device, reads as the default. */
export const puzzleSettingsSchema = z.object({
  mix: z
    .enum(['games', 'mostly_games', 'balanced', 'mostly_lichess', 'lichess'])
    .catch('balanced'),
  difficulty: z
    .enum(['easier', 'standard', 'harder', 'hardest'])
    .catch('standard'),
});
export type PuzzleSettings = z.infer<typeof puzzleSettingsSchema>;
const run = z.object({
  started_at: z.string(),
  finished_at: z.string().nullable(),
  status: z.string(),
  new_games: count.nullable(),
  games_analysed: count.nullable(),
  errors: z.array(z.string()),
});
export const settingsSchema = z.object({
  accounts: z.array(
    linkedAccountSchema.extend({ synced_through: z.string().nullable() }),
  ),
  running: z.boolean(),
  last_run: run.nullable(),
  earlier_runs: z.array(run),
  current_run: z
    .object({ started_at: z.string(), progress: z.unknown() })
    .nullable(),
  engine: z.string().nullable(),
  nodes: z.number().int().positive(),
  // A backend from before practice paces omits it; it serves Standard's amount.
  pace: practicePaceSchema.default('standard'),
  puzzles: puzzleSettingsSchema.default({
    mix: 'balanced',
    difficulty: 'standard',
  }),
  fsrs: z.object({
    personal: z.boolean(),
    reviews: count,
    needed: count,
    tuned_reviews: count.nullable(),
  }),
  your_data: z.object({
    games: count,
    analysed: count,
    first_game: z.string().nullable(),
    approx_bytes: count,
  }),
  limits: meSchema.shape.limits,
  /** Only records kept on the device have them. */
  puzzle_sites: puzzleSitesSchema.optional(),
});
export type AccountSettings = z.infer<typeof settingsSchema>;
