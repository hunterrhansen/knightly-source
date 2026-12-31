/** The puzzles that come with the app, read when first needed. */
export const readPuzzles = async (): Promise<
  typeof import('./puzzle-library.json')
> => require('./puzzle-library.json');
