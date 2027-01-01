import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountSettings } from '../../lib/api/settings-contract';
import type { SitePuzzles } from '../../lib/api/site-puzzles-contract';
import { useSessionScope } from '../../lib/auth/session-boundary';
import {
  countLichessPuzzles,
  type LichessCode,
} from '../../lib/lichess-puzzles';
import { askLichess, takeLichessReturn } from './lichess-sign-in';

export type PuzzleCountsProps = {
  settings: AccountSettings;
  disabled: boolean;
};
export const savedCount = (count?: SitePuzzles) =>
  count ? `${count.solved.toLocaleString()} solved` : 'Not added yet';
export const puzzleCountsFooter =
  'Shown on Progress. Chess.com does not share this number, so copy it from your puzzle stats there. Lichess asks you to allow Knightly to read your puzzle activity; that access ends when the count is done. Your results are saved to your Knightly account so practice can pick the themes you miss, and they stay if you remove the total.';

/** Puzzles solved on Chess.com (typed in) and Lichess (counted after sign-in). */
export function usePuzzleCounts({ settings, disabled }: PuzzleCountsProps) {
  const { scope } = useSessionScope();
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState('');
  /** Lichess solves found so far, while counting. */
  const [found, setFound] = useState<number>();
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController>(undefined);
  useEffect(() => () => running.current?.abort(), []);

  const run = useCallback(
    async (work: (signal: AbortSignal) => Promise<unknown>) => {
      if (running.current || !scope.isCurrent()) return;
      const call = new AbortController();
      running.current = call;
      const here = () => scope.isCurrent() && !call.signal.aborted;
      setBusy(true);
      setMessage('');
      try {
        await work(call.signal);
        if (here())
          await scope.queryClient.invalidateQueries({ queryKey: scope.meKey });
      } catch (error) {
        if (here())
          setMessage(
            error instanceof Error ? error.message : 'Could not save that.',
          );
      } finally {
        running.current = undefined;
        if (here()) {
          setBusy(false);
          setFound(undefined);
        }
      }
    },
    [scope],
  );
  const count = useCallback(
    async (code: LichessCode, signal: AbortSignal) => {
      setFound(0);
      const { solved, handle, results } = await countLichessPuzzles(
        code,
        signal,
        (so) => !signal.aborted && setFound(so),
      );
      if (signal.aborted || !scope.isCurrent()) return;
      await scope.api.saveLichessResults(results);
      if (!solved)
        throw new Error('Lichess has no solved puzzles for you yet.');
      await scope.api.setSitePuzzles('lichess', {
        solved,
        ...(handle && { handle }),
      });
    },
    [scope],
  );
  useEffect(() => {
    const code = takeLichessReturn();
    if (code) void run((signal) => count(code, signal));
  }, [run, count]);

  return {
    sites: settings.puzzle_sites ?? {},
    typed,
    setTyped: (value: string) => {
      setTyped(value);
      setMessage('');
    },
    message,
    unavailable: disabled || busy,
    lichessLabel:
      found !== undefined
        ? `Counting… ${found.toLocaleString()} so far. Keep this page open.`
        : settings.puzzle_sites?.lichess
          ? 'Count again on Lichess'
          : 'Sign in to Lichess to count',
    saveTyped: () => {
      const digits = typed.replace(/[\s,.]/g, '');
      if (!/^\d{1,7}$/.test(digits) || !Number(digits)) {
        setMessage('Enter the number of puzzles you solved, such as 1,250.');
        return;
      }
      void run(async () => {
        await scope.api.setSitePuzzles('chesscom', { solved: Number(digits) });
        setTyped('');
      });
    },
    countLichess: () =>
      void run(async (signal) => {
        const linked = settings.accounts.find(
          ({ source }) => source === 'lichess',
        );
        const code = await askLichess(linked?.handle);
        if (code) await count(code, signal);
      }),
    remove: (site: 'chesscom' | 'lichess') =>
      void run(() => scope.api.setSitePuzzles(site, null)),
  };
}
