import { z } from 'zod';

/** Puzzles solved on a chess site. Chess.com does not share this number, so
 * you type it in; Lichess counts are read after signing in there. */
const sitePuzzlesSchema = z.object({
  solved: z.number().int().positive(),
  /** The day it was typed in or counted. */
  on: z.iso.date(),
  /** The Lichess account counted. */
  handle: z.string().optional(),
});
export const puzzleSitesSchema = z.object({
  chesscom: sitePuzzlesSchema.optional(),
  lichess: sitePuzzlesSchema.optional(),
});
export type SitePuzzles = z.infer<typeof sitePuzzlesSchema>;
export type PuzzleSites = z.infer<typeof puzzleSitesSchema>;
export type PuzzleSite = keyof PuzzleSites;
