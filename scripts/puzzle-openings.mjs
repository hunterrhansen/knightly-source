// Adds puzzles from the openings Knightly teaches to the app's own library, and
// marks the ones already there. Run it after scripts/puzzle-library.mjs, over the
// puzzle file from database.lichess.org (the only one with opening names):
//   zstd -dc lichess_db_puzzle.csv.zst | node scripts/puzzle-openings.mjs
// Each opening gets the same number at each difficulty, played from the side its
// course teaches. Lichess names an opening only for puzzles early in a game.
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const PER_BAND = 40;
const BAND = 200;
const LOWEST = 400;
const HIGHEST = 2200;
const FILE = 'src/lib/puzzle-library.json';
/** The Lichess names each course (src/features/openings/repertoires.json) covers. */
const courses = {
  'london-white':
    /^(Queens_Pawn_Game_(Accelerated_)?London_System|Indian_Defense_London_System|London_System)/,
  'queens-gambit-white': /^(Queens_Gambit|Slav_Defense|Semi-Slav_Defense)/,
  'italian-white': /^(Italian_Game|Four_Knights_Game_Italian_Variation)/,
  'ruy-lopez-white': /^Ruy_Lopez/,
  'e4-other-defenses-white':
    /^(Sicilian_Defense_Alapin|French_Defense_Advance|Caro-Kann_Defense_Advance|Scandinavian_Defense|Pirc_Defense|Philidor_Defense|Modern_Defense|Alekhine_Defense|Nimzowitsch_Defense|Owen_Defense|St_George_Defense)/,
  'kings-indian-black': /^Kings_Indian_Defense/,
  'pirc-black': /^Pirc_Defense/,
  'modern-black': /^Modern_Defense/,
  'accelerated-dragon-black':
    /^Sicilian_Defense_(Accelerated_Dragon|Hyperaccelerated)/,
  'caro-kann-black': /^Caro-Kann_Defense/,
  'french-black': /^French_Defense/,
  'petrov-black': /^(Russian_Game|Petrovs_Defense)/,
};
const openings = Object.keys(courses);
const library = JSON.parse(readFileSync(FILE, 'utf8'));
const rows = new Map(
  library.puzzles.split('\n').map((row) => {
    const fields = row.split('|');
    return [fields[0], fields.slice(0, 5)];
  }),
);
const before = rows.size;
const found = [];
for await (const line of createInterface({ input: process.stdin })) {
  // No field holds a comma or a quote.
  const [id, fen, moves, rating, , popularity, plays, themes, , tags] =
    line.split(',');
  if (!tags || id === 'PuzzleId') continue;
  // The opponent moves first, so the learner has the other side.
  const side = fen.split(' ')[1] === 'w' ? '-black' : '-white';
  const names = tags.split(' ');
  const taught = openings.filter(
    (key) =>
      key.endsWith(side) && names.some((name) => courses[key].test(name)),
  );
  if (!taught.length) continue;
  const good =
    Number(popularity) >= 85 &&
    Number(plays) >= 200 &&
    Number(rating) >= LOWEST &&
    Number(rating) < HIGHEST;
  if (good || rows.has(id))
    found.push({ id, fen, moves, rating, themes: themes.split(' '), taught });
}
found.sort((a, b) => (a.id < b.id ? -1 : 1));
const filled = new Map();
for (const { id, fen, moves, rating, themes, taught } of [
  ...found.filter(({ id }) => rows.has(id)),
  ...found.filter(({ id }) => !rows.has(id)),
]) {
  const quotas = taught.map((key) => `${key} ${Math.floor(rating / BAND)}`);
  if (
    !rows.has(id) &&
    !quotas.some((quota) => (filled.get(quota) ?? 0) < PER_BAND)
  )
    continue;
  for (const quota of quotas) filled.set(quota, (filled.get(quota) ?? 0) + 1);
  for (const theme of themes)
    if (!library.themes.includes(theme)) library.themes.push(theme);
  const row = rows.get(id) ?? [
    id,
    fen.split(' ').slice(0, 4).join(' '),
    moves,
    rating,
    themes.map((theme) => library.themes.indexOf(theme)).join(' '),
  ];
  rows.set(id, [...row, taught.map((key) => openings.indexOf(key)).join(' ')]);
}
writeFileSync(
  FILE,
  `${JSON.stringify({
    difficulty: library.difficulty,
    themes: library.themes,
    openings,
    puzzles: [...rows.values()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map((row) => row.join('|'))
      .join('\n'),
  })}\n`,
);
console.log(`${before} puzzles before, ${rows.size} now`);
for (const key of openings) {
  const bands = [];
  for (let band = LOWEST / BAND; band < HIGHEST / BAND; band += 1)
    bands.push(filled.get(`${key} ${band}`) ?? 0);
  console.log(key, bands.join(' '));
}
