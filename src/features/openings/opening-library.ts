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
type Scheduled = {
  due: string;
  firstDay: string;
  lastDay: string;
  /** Every day it was answered. */
  days: readonly string[];
};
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

export type OpeningsToday = {
  /** Whether any opening has been started; new moves come only from those. */
  started: boolean;
  /** The openings started, by id. */
  studying: string[];
  answered: number;
  left: number;
  /** The opening to answer next, and its first position. */
  next?: Pick<Opening, 'id' | 'title' | 'side'> & { fen: string };
  /** When the moves answered today come back, soonest first. */
  returning: { due: string; title: string; count: number }[];
};

/** Today's opening practice, over the openings the learner has started. */
export function openingsToday(
  schedule: Schedule,
  today: string,
): OpeningsToday {
  let answered = 0;
  let due = 0;
  let fresh = 0;
  const studying: string[] = [];
  let next: { opening: Opening; card: string; due: boolean } | undefined;
  const returning: OpeningsToday['returning'] = [];
  for (const opening of openings()) {
    if (!opening.cards.some((card) => schedule.has(card))) continue;
    studying.push(opening.id);
    const now = ready(opening, schedule, today);
    due += now.due.length;
    fresh += now.fresh.length;
    // Moves due for review come before another opening's new ones.
    const card = now.due[0] ?? now.fresh[0];
    if (card && (!next || (now.due.length > 0 && !next.due)))
      next = { opening, card, due: now.due.length > 0 };
    const days = new Map<string, number>();
    for (const card of opening.cards) {
      const saved = schedule.get(card);
      if (saved?.lastDay !== today) continue;
      answered += 1;
      if (saved.due > today)
        days.set(saved.due, (days.get(saved.due) ?? 0) + 1);
    }
    for (const [due, count] of days)
      returning.push({ due, title: opening.title, count });
  }
  const at = next && findCard(next.opening, next.card);
  const fen = at && next?.opening.lines[at.line]?.steps[at.ply]?.fen;
  return {
    started: studying.length > 0,
    studying,
    answered,
    left: due + Math.min(fresh, newLeft(schedule, today)),
    next:
      next && fen
        ? {
            id: next.opening.id,
            title: next.opening.title,
            side: next.opening.side,
            fen,
          }
        : undefined,
    returning: returning.sort((a, b) => a.due.localeCompare(b.due)),
  };
}

/** The moves answered on a day, or due on one to come, and their openings. */
export type OpeningsOn = { moves: number; titles: string[] };
export function openingsOn(
  schedule: Schedule,
  date: string,
  which: 'answered' | 'due',
): OpeningsOn {
  let moves = 0;
  const titles: string[] = [];
  for (const { cards, title } of openings()) {
    const count = cards.filter((card) => {
      const saved = schedule.get(card);
      return which === 'due' ? saved?.due === date : saved?.days.includes(date);
    }).length;
    moves += count;
    if (count) titles.push(title);
  }
  return { moves, titles };
}
