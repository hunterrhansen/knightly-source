import { useQuery } from '@tanstack/react-query';
import { accountKey } from '../../lib/account-queries';
import { useSessionScope } from '../../lib/auth/session-boundary';
import { Notice } from '../../ui';
import { useOpeningsOn } from '../openings/opening-progress';
import { DayCard } from './session-card';
import { useGameProgress } from './use-study-progress';

/** A day other than today, from the account's saved data and this device's
 * openings and master games. */
export function LiveDay({
  date,
  today,
  owner,
}: {
  date: string;
  today: string;
  owner: string | undefined;
}) {
  const { scope } = useSessionScope();
  const log = useQuery({
    queryKey: [...accountKey(scope, 'day-log'), date],
    queryFn: ({ signal }) => scope.api.dayLog?.(date, signal) ?? null,
  });
  const openings = useOpeningsOn(date, date > today ? 'due' : 'answered');
  const gamePly = useGameProgress(owner, date);
  if (log.error || log.data === null)
    return (
      <Notice
        title="This day is unavailable"
        message={log.error?.message}
        action="Retry"
        onAction={() => void log.refetch()}
      />
    );
  // Read from this device, so there is nothing worth showing meanwhile.
  if (!log.data || !openings || gamePly === undefined) return null;
  return (
    <DayCard detail={{ log: log.data, openings, gamePly }} today={today} />
  );
}
