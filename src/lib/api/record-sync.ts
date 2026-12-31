import { z } from 'zod';
import { ApiError, httpError } from './api-error';

const recordSchema = z.object({
  kind: z.string(),
  id: z.string(),
  data: z.record(z.string(), z.unknown()),
});
const pageSchema = z.object({
  records: z.array(recordSchema),
  revision: z.number().int().nonnegative(),
  more: z.boolean(),
});
export type SavedRecord = z.infer<typeof recordSchema>;
/** An edit made on this device, which the server merges by its time. */
export type RecordChange = SavedRecord & { updated_at: string };
export type RecordPage = z.infer<typeof pageSchema>;

/** The first download's pages carry whole games, so slow networks need time. */
const TIMEOUT_MS = 60_000;
/** Most records in one page. A page of whole games is about 7 MB of text. */
export const PAGE_SIZE = 200;

/** Sends this device's changes, at most 500, then returns the account's
 * records changed after `since`, oldest first. Only the owner
 * named in the session token can read them. */
export async function fetchRecords(
  service: { url: string; key: string },
  owner: string,
  token: () => Promise<string | null>,
  since: number,
  lifetime: AbortSignal,
  changes: readonly RecordChange[] = [],
  fetcher: typeof fetch = (...args) => fetch(...args),
): Promise<RecordPage> {
  const call = new AbortController();
  const abort = () => call.abort();
  lifetime.addEventListener('abort', abort);
  const timer = setTimeout(abort, TIMEOUT_MS);
  try {
    const jwt = await token();
    if (lifetime.aborted) throw new ApiError('cancelled', 'Sync cancelled.');
    if (!jwt) throw new ApiError('network', 'Sign-in is not available yet.');
    const response = await fetcher(`${service.url}/rest/v1/rpc/sync_records`, {
      method: 'POST',
      signal: call.signal,
      headers: {
        apikey: service.key,
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
        'Content-Profile': 'knightly_sync',
      },
      body: JSON.stringify({
        owner_id: owner,
        changes,
        since,
        page_size: PAGE_SIZE,
      }),
    });
    if (!response.ok) throw httpError(response.status);
    const page = pageSchema.safeParse(await response.json());
    if (!page.success)
      throw new ApiError('invalid-response', 'Saved data could not be read.');
    return page.data;
  } catch (error) {
    if (lifetime.aborted) throw new ApiError('cancelled', 'Sync cancelled.');
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      'network',
      'Could not connect to Knightly. Check your connection.',
    );
  } finally {
    clearTimeout(timer);
    lifetime.removeEventListener('abort', abort);
  }
}
