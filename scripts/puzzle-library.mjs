// Picks the app's own puzzles from the full library, a tab-separated table of
// puzzle_id, fen, moves, rating, popularity, plays, themes and url:
//   node scripts/puzzle-library.mjs <lichess_puzzles.tsv>
// Every theme the course or a review position can ask for gets the same number
// at each difficulty, short ones first. Then run scripts/puzzle-openings.mjs.
import { readFileSync, writeFileSync } from 'node:fs';

const PER_BAND = 40;
const BAND = 200;
const tactics =
  'hangingPiece fork pin skewer discoveredAttack backRankMate mate promotion enPassant advancedPawn trappedPiece smotheredMate';
const course = readFileSync('src/lib/curriculum.ts', 'utf8');
const posts = [
  ...course.matchAll(/^ {2}\['([\w-]+)', .+, \[\n((?: {4}\[.*\n)+)/gm),
].map(([, key, lessons]) => ({
  key,
  themes: [...lessons.matchAll(/'([^']*)'\],$/gm)].flatMap(([, themes]) =>
    themes.split(' ').filter(Boolean),
  ),
}));
const wanted = new Set([
  ...tactics.split(' '),
  ...posts.flatMap(({ themes }) => themes),
]);
const all = readFileSync(process.argv[2], 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((row) => {
    const [id, fen, moves, rating, , , themes] = row.split('\t');
    return {
      id,
      fen,
      moves: moves.split(' '),
      rating: Number(rating),
      themes: themes.split(' '),
    };
  })
  .filter(({ moves }) => moves.length >= 2 && moves.length % 2 === 0)
  .sort((a, b) => (a.id < b.id ? -1 : 1));
const short = ({ moves }) => moves.length <= 4;
const filled = new Map();
const kept = new Set();
for (const puzzle of [
  ...all.filter(short),
  ...all.filter((other) => !short(other)),
]) {
  const quotas = puzzle.themes
    .filter((theme) => wanted.has(theme))
    .map((theme) => `${theme} ${Math.floor(puzzle.rating / BAND)}`);
  if (!quotas.some((quota) => (filled.get(quota) ?? 0) < PER_BAND)) continue;
  for (const quota of quotas) filled.set(quota, (filled.get(quota) ?? 0) + 1);
  kept.add(puzzle);
}
const names = [...new Set([...kept].flatMap(({ themes }) => themes))].sort();
/** How hard each post's puzzles usually are, over the full library. */
const difficulty = Object.fromEntries(
  posts.flatMap(({ key, themes }) => {
    const ratings = all
      .filter((puzzle) => puzzle.themes.some((theme) => themes.includes(theme)))
      .map(({ rating }) => rating)
      .sort((a, b) => a - b);
    return ratings.length
      ? [[key, ratings[Math.ceil(ratings.length / 2) - 1]]]
      : [];
  }),
);
writeFileSync(
  'src/lib/puzzle-library.json',
  `${JSON.stringify({
    difficulty,
    themes: names,
    puzzles: [...kept]
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map(({ id, fen, moves, rating, themes }) =>
        [
          id,
          fen.split(' ').slice(0, 4).join(' '),
          moves.join(' '),
          rating,
          themes.map((theme) => names.indexOf(theme)).join(' '),
        ].join('|'),
      )
      .join('\n'),
  })}\n`,
);
console.log(`${kept.size} of ${all.length} puzzles, ${wanted.size} themes`);
for (const theme of wanted) {
  const count = [...kept].filter((p) => p.themes.includes(theme)).length;
  if (count < 150) console.log(`few: ${theme} ${count}`);
}
