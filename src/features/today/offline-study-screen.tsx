import { router } from 'expo-router';
import { useState } from 'react';
import type { StudyIdentity } from '../../lib/api/study-sync';
import { useFoundation } from '../../lib/auth/auth-provider';
import { Body, Button, Card, Page } from '../../ui';
import { dailyGame, studySide } from './master-study';
import { MasterStudyScreen, SignedInMasterStudy } from './master-study-screen';
import { clock, MatePractice, SignedInMatePractice } from './mate-practice';
import { useStudyProgress, useToday } from './use-study-progress';

export function OfflineStudyScreen() {
  const { study, phase } = useFoundation();
  const day = useToday();
  return (
    <Study
      key={JSON.stringify([study?.owner, day])}
      day={day}
      identity={study}
      signedIn={phase === 'signed-in'}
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
  signedIn,
  day,
  exit,
}: {
  identity?: StudyIdentity;
  signedIn: boolean;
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
  // The analysis board belongs to an account.
  const MasterStudy = signedIn ? SignedInMasterStudy : MasterStudyScreen;
  const Mates = signedIn ? SignedInMatePractice : MatePractice;
  if (mode === 'game')
    return (
      <MasterStudy
        saved={{
          exit: menu,
          resume: progress.ply,
          record: (ply) => progress.record({ ply }),
          finish: {
            label: 'Practice puzzles · 15 min',
            short: 'Puzzles',
            onPress: () => open('mates'),
          },
        }}
      />
    );
  if (mode === 'mates')
    return <Mates day={day} progress={progress} exit={menu} />;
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
