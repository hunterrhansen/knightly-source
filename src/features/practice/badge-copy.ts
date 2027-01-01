/** What a practice badge means, shown in the coach's bubble when it is tapped. */
export type BadgeAbout = { title: string; body: string };

/** The badge's own words, as practice-screen.tsx works them out for the item shown. */
export type Badge =
  | { kind: 'safety'; part: string }
  | { kind: 'same-idea'; defends: boolean }
  | { kind: 'taught'; place: string; lesson: string }
  | { kind: 'review' }
  | { kind: 'test' }
  | { kind: 'theme'; name: string }
  | { kind: 'rated'; rating: number };

const SAFETY_PART: Record<string, string> = {
  Threats: 'Here: what do they threaten?',
  Captures: 'Here: what’s loose to take?',
  'Their reply': 'Here: what did your move allow?',
};

/** Two short lines at most: the bubble keeps one height, so the board never moves. */
export function badgeAbout(badge: Badge): BadgeAbout {
  switch (badge.kind) {
    case 'safety':
      return {
        title: `Safety check · ${badge.part}`,
        body: `Before every move: checks, captures, threats. ${SAFETY_PART[badge.part] ?? ''}`.trim(),
      };
    case 'same-idea':
      if (badge.defends)
        return {
          title: 'Defend',
          body: 'Your move let them in. Here, find the move that keeps you safe.',
        };
      return {
        title: 'Same idea',
        body: 'The tactic you just found, in a new position. One idea, many shapes.',
      };
    case 'taught':
      return {
        title: badge.lesson,
        body: `Practice this idea: ${badge.lesson}.`,
      };
    case 'test':
      return {
        title: 'Practice check',
        body: 'Twelve positions on this topic. Aim for ten correct answers, then apply the idea in your games.',
      };
    case 'review':
      return {
        title: 'Mixed review',
        body: 'A previously practiced idea, not named. Recognize it in a new position.',
      };
    case 'theme':
      return {
        title: badge.name,
        body: 'What you chose for this extra practice.',
      };
    case 'rated':
      return {
        title: `Rated ${badge.rating}`,
        body: 'The puzzle’s Lichess rating. Choose how hard yours are in Settings, Puzzles.',
      };
  }
}

/** Where a puzzle comes from: a position from one of your games, or Lichess. */
export type Source =
  | {
      kind: 'game';
      opponent: string | null;
      speed?: string | null;
      played_at?: string | null;
    }
  | { kind: 'lichess'; test: boolean };
export const sourceNames = { game: 'Your game', lichess: 'Lichess' } as const;

/** Which game it was, and never what you played in it: that would give away
 * the question before it is answered. */
export function sourceAbout(source: Source): BadgeAbout {
  const title = sourceNames[source.kind];
  if (source.kind === 'lichess')
    return {
      title,
      body: source.test
        ? 'From the Lichess puzzle library, picked for this practice check.'
        : 'From the Lichess puzzle library, picked for your level.',
    };
  const { opponent, speed, played_at } = source;
  const played = new Date(played_at ?? '');
  const on = Number.isNaN(played.getTime())
    ? ''
    : ` on ${played.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  return {
    title,
    body: `From your ${speed ? `${speed} ` : ''}game against ${opponent ?? 'an unknown opponent'}${on}.`,
  };
}
