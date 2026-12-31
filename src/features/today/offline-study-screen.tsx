import { Chess } from 'chess.js';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Chessboard, type MoveAttempt } from '../../chess/board';
import { legalMoves } from '../../chess/move';
import type { StudyIdentity } from '../../lib/api/study-sync';
import { useFoundation } from '../../lib/auth/auth-provider';
import { Body, Button, Card, Page } from '../../ui';
import { dailyGame, studySide } from './master-study';
import { MasterStudyScreen } from './master-study-screen';
import mates from './mates.json';
import { localDay, useStudyProgress } from './use-study-progress';

export function OfflineStudyScreen() {
  const { study, phase } = useFoundation();
  const [day, setDay] = useState(() => localDay(new Date()));
  useEffect(() => {
    const refresh = () => setDay(localDay(new Date()));
    const timer = setInterval(refresh, 10000);
    const sub = AppState.addEventListener('change', refresh);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return (
    <Study
      key={JSON.stringify([study?.owner, day])}
      day={day}
      identity={study}
      exit={() =>
        router.canGoBack()
          ? router.back()
          : router.replace(phase === 'signed-in' ? '/' : '/sign-in')
      }
    />
  );
}
function Study({
  identity,
  day,
  exit,
}: {
  identity?: StudyIdentity;
  day: string;
  exit: () => void;
}) {
  const [mode, open] = useState<'menu' | 'game' | 'mates'>('menu');
  const progress = useStudyProgress(identity, day);
  const menu = () => {
    open('menu');
    void progress.sync();
  };
  const game = dailyGame(new Date(`${day}T12:00:00`));
  const length = game.score.split(' ').length;
  if (mode === 'game')
    return (
      <MasterStudyScreen
        offline={{
          exit: menu,
          status: progress.status,
          resume: progress.ply,
          record: (ply) => progress.record({ ply }),
          puzzles: () => open('mates'),
        }}
      />
    );
  if (mode === 'mates')
    return <Puzzles day={day} progress={progress} exit={menu} />;
  return (
    <Page
      safeArea
      title="Offline study"
      onBack={() => {
        void progress.sync();
        exit();
      }}
    >
      <Body>{progress.ready ? progress.status : 'Opening local study…'}</Body>
      <Card eyebrow="Today · 30 min">
        <Body>
          {game.opening} as {studySide(game) === 'w' ? 'White' : 'Black'} ·{' '}
          {game.white} – {game.black}
        </Body>
        <Body>
          {progress.ply >= length
            ? 'Game complete'
            : progress.ply
              ? `Through move ${Math.ceil(progress.ply / 2)}`
              : 'Predict the moves and replay the full game.'}
        </Body>
        <Button disabled={!progress.ready} onPress={() => open('game')}>
          {progress.ply >= length
            ? 'Review game'
            : progress.ply
              ? 'Resume game'
              : 'Study the game'}
        </Button>
      </Card>
      <Card eyebrow="Mate in one · 15 min">
        <Body>
          {clock(progress.seconds)} of 15:00 · {progress.solved} solved
        </Body>
        <Button disabled={!progress.ready} onPress={() => open('mates')}>
          {progress.seconds >= 900 ? 'Extra puzzles' : 'Practice puzzles'}
        </Button>
      </Card>
      {progress.canSync && (
        <Button variant="secondary" onPress={() => void progress.sync()}>
          Sync now
        </Button>
      )}
    </Page>
  );
}
function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
function Puzzles({
  progress,
  exit,
  day,
}: {
  progress: ReturnType<typeof useStudyProgress>;
  exit: () => void;
  day: string;
}) {
  const [index, next] = useState(
    () => Math.floor(Date.parse(day) / 86400000) + progress.solved,
  );
  const [result, set] = useState<'miss' | 'mate' | 'hint' | null>(null);
  const [paused, pause] = useState(false);
  const fen = mates[index % mates.length] ?? '';
  const side = fen.includes(' w ') ? 'w' : 'b';
  const { record, seconds } = progress;
  const running = !paused && result !== 'mate' && seconds < 900;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') record({ seconds: 1 });
    }, 1000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') pause(true);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [running, record]);
  function attempt(move: MoveAttempt) {
    if (paused || result === 'mate' || move.positionId !== String(index))
      return;
    const chess = new Chess(fen);
    chess.move(move);
    if (chess.isCheckmate()) {
      set('mate');
      record({ solved: 1 });
    } else set('miss');
  }
  return (
    <Page safeArea title="Mate in one" onBack={exit}>
      <Body>
        {seconds >= 900
          ? '15 minutes complete'
          : `${clock(900 - seconds)} left`}{' '}
        · {progress.solved} solved
      </Body>
      <Body>{side === 'w' ? 'White' : 'Black'} to move</Body>
      <Chessboard
        key={index}
        orientation={side}
        position={{ id: String(index), fen }}
        policy={
          paused || result === 'mate'
            ? { mode: 'read-only' }
            : {
                mode: 'movable',
                sides: [side],
                moves: legalMoves(fen),
                submissionEnabled: true,
              }
        }
        presentation={{ showDestinations: true, highlights: [], arrows: [] }}
        onAttempt={attempt}
      />
      {result === 'mate' ? (
        <Body>Checkmate! {solution(fen)}</Body>
      ) : result === 'miss' ? (
        <Body>That leaves an escape. Try again.</Body>
      ) : result === 'hint' ? (
        <Body>
          Look at the piece on{' '}
          {
            new Chess(fen)
              .moves({ verbose: true })
              .find((m) => m.san.endsWith('#'))?.from
          }
          .
        </Body>
      ) : null}
      {result === 'mate' ? (
        <Button
          onPress={() => {
            set(null);
            next(index + 1);
          }}
        >
          Next puzzle
        </Button>
      ) : (
        <Button disabled={paused} onPress={() => set('hint')}>
          Hint
        </Button>
      )}
      {(seconds < 900 || paused) && (
        <Button variant="secondary" onPress={() => pause(!paused)}>
          {paused ? 'Resume' : 'Pause'}
        </Button>
      )}
      <Button variant="text" onPress={exit}>
        Back to study
      </Button>
    </Page>
  );
}
function solution(fen: string) {
  return new Chess(fen).moves().find((m) => m.endsWith('#'));
}
