import type { ImportStatus, Onboarding } from '../../lib/api/import-contract';
import { Body, Notice } from '../../ui';
import { importPhase } from './import-phase';
export function ImportProgress({
  progress,
  status,
}: {
  progress: Onboarding;
  status?: ImportStatus;
}) {
  const phase = importPhase(progress, status);
  if (phase === 'new') return null;
  return (
    <>
      <Notice
        title={
          phase === 'processing'
            ? 'Bringing in your games…'
            : phase === 'failed'
              ? 'Import needs attention'
              : phase === 'empty'
                ? 'No games found yet'
                : phase === 'ready'
                  ? 'Your newest games are analyzed'
                  : 'Your games are imported'
        }
        message={
          phase === 'processing'
            ? 'You can leave this screen. Keep Knightly open until it finishes.'
            : phase === 'failed'
              ? `${status?.last_run?.errors.join(' ')} Your imported games are kept; try syncing again.`
              : phase === 'empty'
                ? 'Play a game, then sync again. New games can take a few hours to appear.'
                : undefined
        }
      />
      <Body>
        {progress.games} games imported · {progress.analysed} analyzed
      </Body>
      {phase === 'processing' && progress.step && (
        <Body>
          Current step:{' '}
          {progress.step.startsWith('sync:')
            ? 'Importing games'
            : progress.step === 'analyze'
              ? 'Analyzing games'
              : 'Preparing your games'}
        </Body>
      )}
    </>
  );
}
