import { QueryClient } from '@tanstack/react-query';
import { invalidateAccount } from '../account-queries';
import { type ApiClient, createApi } from '../api/client';
import { fetchRecords } from '../api/record-sync';
import { createSavedApi } from '../api/saved-api';
import { syncService } from '../api/study-sync';
import { createGameImport, type GameImport } from '../game-import';
import { createQueryCache } from '../query-cache';
import { recordStore } from '../record-store';
import { createSavedRecords, type SavedRecords } from '../saved-records';
export type SessionIdentity = Readonly<{
  apiOrigin: string;
  userId: string;
  sessionId: string;
  /** Serves the account from its records on this device, not the old server. */
  saved?: boolean;
}>;
export type SessionScope = {
  apiOrigin: string;
  api: ApiClient;
  /** The account's data on this device, when the session is served from it. */
  records?: SavedRecords;
  /** Brings in and analyzes that session's new games. */
  imports?: GameImport;
  queryClient: QueryClient;
  meKey: readonly string[];
  cache: ReturnType<typeof createQueryCache>;
  isCurrent: () => boolean;
  dispose: () => void;
};
export function createSessionScope(
  identity: SessionIdentity,
  getToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): SessionScope {
  let current = true;
  const lifetime = new AbortController();
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 5 * 60 * 1000,
        // The device answers saved data, so being offline must not pause it.
        ...(identity.saved && { networkMode: 'always' }),
      },
      mutations: { retry: false },
    },
  });
  const meKey = [
    'account',
    identity.apiOrigin,
    identity.userId,
    identity.sessionId,
    'me',
  ] as const;
  const cache = createQueryCache(meKey);
  cache.configureClient(queryClient);
  const service = identity.saved ? syncService : undefined;
  const records =
    service &&
    createSavedRecords({
      owner: identity.userId,
      store: recordStore,
      fetchPage: (since, signal, changes) =>
        fetchRecords(
          service,
          identity.userId,
          getToken,
          since,
          signal,
          changes,
        ),
    });
  records?.subscribe(() => {
    if (current) void invalidateAccount({ meKey, queryClient }, 'synced');
  });
  const imports =
    records &&
    createGameImport(records, lifetime.signal, undefined, () => {
      if (current) void invalidateAccount({ meKey, queryClient }, 'games');
    });
  const api = records
    ? createSavedApi(records, () => current, imports)
    : createApi({
        baseUrl: identity.apiOrigin,
        getToken,
        isCurrent: () => current,
        lifetime: lifetime.signal,
        fetcher,
      });
  return {
    apiOrigin: identity.apiOrigin,
    api,
    records,
    imports,
    queryClient,
    meKey,
    cache,
    isCurrent: () => current,
    dispose() {
      if (!current) return;
      current = false;
      cache.stop();
      records?.dispose();
      // Observer teardown and cancelled fetches can schedule GC after clear().
      // Discarded scopes need no timers, including late hydration callbacks.
      const defaults = queryClient.getDefaultOptions();
      queryClient.setDefaultOptions({
        ...defaults,
        queries: { ...defaults.queries, gcTime: Infinity },
      });
      for (const query of queryClient.getQueryCache().getAll())
        query.setOptions({ ...query.options, gcTime: Infinity });
      lifetime.abort();
      void queryClient.cancelQueries();
      queryClient.clear();
    },
  };
}
