/** The puzzles that come with the app, fetched when first needed. */
export const readPuzzles = async (): Promise<
  typeof import('./puzzle-library.json')
> => {
  const file = await import('./puzzle-library.json');
  return file.default ?? file;
};
