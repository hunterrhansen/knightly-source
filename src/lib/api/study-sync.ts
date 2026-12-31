import { z } from 'zod';

const count = z.number().int().min(0).max(86400);
const runs = z.array(
  z.object({
    day: z.string().regex(/^\d{4}-\d\d-\d\d$/),
    id: z.string().regex(/^[a-z0-9-]{1,60}$/),
    ply: count,
    seconds: count,
    solved: count,
  }),
);
export type Run = z.infer<typeof runs>[number];
export function mergeRuns(current: Run[], incoming: unknown) {
  const byId = new Map<string, Run>();
  for (const run of [...current, ...runs.parse(incoming)]) {
    const key = `${run.day}/${run.id}`;
    const old = byId.get(key);
    byId.set(
      key,
      old
        ? {
            ...run,
            ply: Math.max(run.ply, old.ply),
            seconds: Math.max(run.seconds, old.seconds),
            solved: Math.max(run.solved, old.solved),
          }
        : run,
    );
  }
  return [...byId.values()];
}
export function totals(rows: Run[], day: string) {
  return rows
    .filter((r) => r.day === day)
    .reduce(
      (a, r) => ({
        ply: Math.max(a.ply, r.ply),
        seconds: a.seconds + r.seconds,
        solved: a.solved + r.solved,
      }),
      { ply: 0, seconds: 0, solved: 0 },
    );
}
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
/** The build's Supabase project, when it names one. */
export const syncService =
  url &&
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) &&
  key?.startsWith('sb_publishable_')
    ? { url, key }
    : undefined;
export const configured = !!syncService;
export type StudyIdentity = {
  owner: string;
  token: () => Promise<string | null>;
};
export async function exchange(
  identity: StudyIdentity,
  rows: Run[],
  signal: AbortSignal,
) {
  if (!configured || !key) throw Error('Sync unavailable');
  const jwt = await identity.token();
  if (!jwt || signal.aborted) throw Error('Session expired');
  const response = await fetch(`${url}/rest/v1/rpc/sync_study`, {
    method: 'POST',
    signal,
    headers: {
      apikey: key,
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
      'Content-Profile': 'knightly_sync',
    },
    body: JSON.stringify({ owner_id: identity.owner, entries: rows }),
  });
  if (!response.ok) throw Error('Sync unavailable');
  return runs.parse(await response.json());
}
