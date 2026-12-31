import bundle from './repertoires.json';

/** New moves introduced a day, shared by all openings. */
const NEW_PER_DAY = 10;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type OpeningStep = {
  fen: string;
  after: string;
  uci: string;
  san: string;
  comment: string;
  /** The saved memory this position trains; absent on the opponent's moves. */
  card?: string;
};
type OpeningLine = { name: string; steps: readonly OpeningStep[] };
export type Opening = {
  id: string;
  title: string;
  side: 'w' | 'b';
  lines: readonly OpeningLine[];
  /** Every position to remember, once each, in teaching order. */
  cards: readonly string[];
};
/** What scheduling needs to know about a position already answered. */
type Scheduled = { due: string; firstDay: string };
export type Schedule = ReadonlyMap<string, Scheduled>;

type Move = [
  parent: number,
  uci: string,
  san: string,
  after: string,
  comment: string,
];

function unpack(packed: (typeof bundle)[number]): Opening {
  const side = packed.side as 'w' | 'b';
  const moves = packed.moves as Move[];
  // A move always follows its parent in the file.
  const steps: OpeningStep[] = [];
  for (const [parent, uci, san, after, comment] of moves) {
    const fen = steps[parent]?.after ?? START;
    const [board, turn, castling, passant] = fen.split(' ');
    steps.push({
      fen,
      after,
      uci,
      san,
      comment,
      // Move counters do not change the decision, so transpositions share it.
      ...(turn === side && {
        card: `${packed.id}/${board} ${turn} ${castling} ${passant}`,
      }),
    });
  }
  const lines = (packed.lines as [string, number][]).map(([name, last]) => {
    const path: OpeningStep[] = [];
    for (let at = last; at >= 0; at = moves[at]?.[0] ?? -1) {
      const step = steps[at];
      if (step) path.unshift(step);
    }
    return { name, steps: path };
  });
  const cards = new Set<string>();
  for (const line of lines)
    for (const { card } of line.steps) if (card) cards.add(card);
  return { id: packed.id, title: packed.title, side, lines, cards: [...cards] };
}

let unpacked: readonly Opening[] | undefined;
export function openings(): readonly Opening[] {
  unpacked ??= bundle.map(unpack);
  return unpacked;
}

/** New moves that can still be introduced today, over all openings. */
export function newLeft(schedule: Schedule, today: string) {
  let started = 0;
  for (const card of schedule.values())
    if (card.firstDay === today) started += 1;
  return Math.max(0, NEW_PER_DAY - started);
}

/** The positions to answer today: all due reviews, then new ones in teaching order. */
export function ready(opening: Opening, schedule: Schedule, today: string) {
  const due: string[] = [];
  const fresh: string[] = [];
  for (const card of opening.cards) {
    const saved = schedule.get(card);
    if (!saved) fresh.push(card);
    else if (saved.due <= today) due.push(card);
  }
  return { due, fresh: fresh.slice(0, newLeft(schedule, today)) };
}

/** Where a position first appears. */
export function findCard(opening: Opening, card: string) {
  for (const [line, { steps }] of opening.lines.entries()) {
    const ply = steps.findIndex((step) => step.card === card);
    if (ply >= 0) return { line, ply };
  }
  return undefined;
}

/** How much there is to answer today, over all openings. */
export function countToday(schedule: Schedule, today: string) {
  let due = 0;
  let fresh = 0;
  for (const opening of openings()) {
    const now = ready(opening, schedule, today);
    due += now.due.length;
    fresh += now.fresh.length;
  }
  return due + Math.min(fresh, newLeft(schedule, today));
}
