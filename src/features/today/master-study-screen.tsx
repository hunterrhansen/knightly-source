import { Chess } from 'chess.js';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Chessboard, type MoveAttempt } from '../../chess/board';
import { legalMoves } from '../../chess/move';
import { createStyles } from '../../theme/theme';
import { Body, Button, Card, Page } from '../../ui';
import {
  dailyGame,
  library,
  type MasterGame,
  openings,
  replay,
  studySide,
} from './master-study';

export type OfflineLesson = {
  resume: number;
  record: (ply: number) => void;
  puzzles: () => void;
  exit: () => void;
  status: string;
};
export function MasterStudyScreen({
  offline,
}: {
  offline?: OfflineLesson;
} = {}) {
  const [daily] = useState(() => dailyGame(new Date()));
  const [game, select] = useState(daily);
  const [browse, setBrowse] = useState(false);
  const [opening, filter] = useState(game.opening);
  const styles = useStyles();
  return (
    <Page
      safeArea
      title={browse ? 'Master games' : 'Master study'}
      onBack={
        offline?.exit ??
        (() => (router.canGoBack() ? router.back() : router.replace('/')))
      }
    >
      {offline && <Body>{offline.status}</Body>}
      {browse ? (
        <>
          <Button onPress={() => setBrowse(false)}>Return to study</Button>
          <View style={styles.row}>
            {openings.map((name) => (
              <Button
                key={name}
                variant={opening === name ? 'primary' : 'secondary'}
                onPress={() => filter(name)}
              >
                {name}
              </Button>
            ))}
          </View>
          <Body>
            {opening} · Play as {opening === 'London' ? 'White' : 'Black'}
          </Body>
          {library
            .filter((g) => g.opening === opening)
            .map((g) => (
              <Button
                key={g.score}
                variant="secondary"
                onPress={() => {
                  select(g);
                  setBrowse(false);
                }}
              >
                {`${g.white} – ${g.black} · ${g.date.slice(0, 4)}`}
              </Button>
            ))}
        </>
      ) : null}
      <View style={browse ? styles.hidden : styles.study}>
        <Lesson
          key={game.score}
          game={game}
          offline={offline}
          daily={game === daily}
          browse={() => {
            filter(game.opening);
            setBrowse(true);
          }}
        />
      </View>
    </Page>
  );
}

function Lesson({
  game,
  browse,
  offline,
  daily,
}: {
  game: MasterGame;
  browse: () => void;
  offline?: OfflineLesson;
  daily: boolean;
}) {
  const styles = useStyles();
  const { moves, start, points } = useMemo(() => replay(game), [game]);
  const side = studySide(game);
  const [ply, seek] = useState(() =>
    Math.min(moves.length, daily ? (offline?.resume ?? 0) : 0),
  );
  const [guess, setGuess] = useState<string>();
  const previous = moves[ply - 1],
    next = moves[ply];
  const fen = previous?.after ?? start;
  const note = game.points[ply];
  const asking = next?.color === side && guess === undefined;

  const jump = (p: number) => {
    seek(p);
    if (daily && p > ply) offline?.record(p);
    setGuess(undefined);
  };
  const attempt = (move: MoveAttempt) => {
    if (asking && move.positionId === String(ply))
      setGuess(new Chess(fen).move(move).san);
  };
  const recent = moves
    .slice(Math.max(0, ply - 6), ply)
    .map((move, index) => {
      const n = Math.floor((ply - Math.min(ply, 6) + index) / 2) + 1;
      return move.color === 'w'
        ? `${n}. ${move.san}`
        : index === 0
          ? `${n}… ${move.san}`
          : move.san;
    })
    .join(' ');
  const master = side === 'w' ? game.white : game.black;
  return (
    <>
      <View>
        <Text style={styles.title} accessibilityRole="header">
          {game.white} – {game.black}
        </Text>
        <Body>
          {game.event} · {game.date.slice(0, 4)}
        </Body>
        <Body>
          {game.opening} · {master} as {side === 'w' ? 'White' : 'Black'}
        </Body>
        <Body>
          30 min study · Move{' '}
          {Math.min(Math.floor(ply / 2) + 1, Math.ceil(moves.length / 2))} of{' '}
          {Math.ceil(moves.length / 2)}
        </Body>
      </View>
      <Chessboard
        key={asking ? 'guess' : 'replay'}
        orientation={side}
        position={{ id: String(ply), fen }}
        policy={
          asking
            ? {
                mode: 'movable',
                sides: [side],
                moves: legalMoves(fen),
                submissionEnabled: true,
              }
            : { mode: 'read-only' }
        }
        presentation={{
          showDestinations: true,
          lastMove: previous
            ? { from: previous.from, to: previous.to }
            : undefined,
          highlights: [],
          arrows:
            guess !== undefined && next
              ? [{ from: next.from, to: next.to, tone: 'line' }]
              : [],
        }}
        onAttempt={attempt}
      />
      <View style={styles.row}>
        <Button
          variant="secondary"
          disabled={!ply}
          onPress={() => jump(ply - 1)}
        >
          Previous
        </Button>
        {next &&
          (note && asking ? (
            <Button onPress={() => setGuess('')}>Reveal move</Button>
          ) : (
            <Button onPress={() => jump(ply + 1)}>Next move</Button>
          ))}
      </View>
      <Card
        eyebrow={
          next
            ? `${next.color === 'w' ? 'White' : 'Black'} to play`
            : `Final position · ${side === 'w' ? '1–0' : '0–1'}`
        }
      >
        <Body>{recent || 'Starting position'}</Body>
        {!next ? (
          <>
            <Body>
              {master} won. Which idea could you use in your own games?
            </Body>
            <Button
              onPress={
                offline?.puzzles ??
                (() => router.replace('/practice?mode=lesson'))
              }
            >
              Practice puzzles · 15 min
            </Button>
            <Button variant="text" onPress={browse}>
              Study another game
            </Button>
          </>
        ) : guess !== undefined ? (
          <>
            <Body>
              {guess === next.san
                ? 'You found it! '
                : guess
                  ? `You chose ${guess}. `
                  : ''}
              {master} played {next.san}.
            </Body>
            {note && <Body>{note}</Body>}
            {guess && guess !== next.san ? (
              <Body>
                Other moves may work too. This comparison is ungraded.
              </Body>
            ) : null}
            <Button variant="text" onPress={() => setGuess(undefined)}>
              Try again
            </Button>
          </>
        ) : note ? (
          <Body>
            Key position {points.indexOf(ply) + 1} of {points.length} · What
            would you play? Make your move or reveal the game move.
          </Body>
        ) : asking ? (
          <Body>
            Try your move on the board or step forward to see what {master}{' '}
            played.
          </Body>
        ) : (
          <Body>
            What is your opponent threatening? Step forward to see their move.
          </Body>
        )}
      </Card>
      <Button variant="text" disabled={!ply} onPress={() => jump(0)}>
        Restart game
      </Button>
      <Button variant="text" onPress={browse}>
        {`Browse all ${library.length} games`}
      </Button>
    </>
  );
}
const useStyles = createStyles((theme) => ({
  study: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: theme.spacing.md,
  },
  hidden: { display: 'none' },
  title: {
    color: theme.colors.ink,
    fontFamily: theme.typography.heading,
    fontSize: 23,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    justifyContent: 'center',
  },
}));
