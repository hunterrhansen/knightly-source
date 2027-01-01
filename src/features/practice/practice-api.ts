export { reasonLabels } from './hide-card';
/** Tonight's next extra watch, from the wall: the path's Extra watch node opens
 * it once tonight's watch is kept (each visit after one finishes starts the next). */
export const EXTRA_WATCH_HREF = '/practice?mode=extra';
/** The same, kept to Lichess puzzles of one theme or opening. */
export const themeHref = (theme: string) =>
  `${EXTRA_WATCH_HREF}&theme=${theme}`;
export { AnalyseButton } from './line-steps';
