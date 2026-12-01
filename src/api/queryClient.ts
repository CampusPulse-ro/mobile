import AsyncStorage from '@react-native-async-storage/async-storage'
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { focusManager, QueryClient, type Query } from '@tanstack/react-query'
import type {
  PersistedClient,
  PersistQueryClientOptions,
} from '@tanstack/react-query-persist-client'
import Constants from 'expo-constants'
import { AppState, Platform } from 'react-native'

/** How long a stored answer stays usable offline: a week covers a long weekend without signal. */
const OFFLINE_FOR_MS = 7 * 24 * 60 * 60_000

/** One cache for the whole app; provided in the root layout. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // One retry for a flaky phone network, then show the error state with a way to try again.
      retry: 1,
      staleTime: 30_000,
      // Kept in memory as long as it's kept on disk, or the stored copy would be dropped early.
      gcTime: OFFLINE_FOR_MS,
    },
    // A write runs at once even when TanStack thinks the phone is offline (the web build, or NetInfo
    // one day): without a connection it fails and the screen says so, instead of waiting, unseen,
    // in a queue that isn't kept (#65).
    mutations: { networkMode: 'always' },
  },
})

// React Native has no window focus: tell TanStack Query when the app comes back to the
// foreground, so stale data refreshes on resume. Set up once, with the client.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (status) => focusManager.setFocused(status === 'active'))
}

/**
 * The cache is also stored on the phone (AsyncStorage), so the last loaded timetable and deadlines
 * show with no connection, or on UPT Wi-Fi, whose firewall blocks our API. Only answers the student
 * could see anyway are stored, never a token. The stored copy expires after a week and is dropped
 * when the app version changes; signing out removes it (`forgetStoredCache`).
 */
const CACHE_SHAPE = 2
const STORED_ROOTS = new Set(['me', 'semester', 'timetable', 'campusVirtual'])

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'campuspulse.queryCache',
  throttleTime: 1000,
  serialize: (client) => JSON.stringify(asStored(client)),
  deserialize: (stored) => asRestored(JSON.parse(stored) as PersistedClient),
})

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: OFFLINE_FOR_MS,
  // Bump CACHE_SHAPE when a stored query's data changes shape, so an old copy is never read.
  buster: `${Constants.expoConfig?.version ?? ''}:${CACHE_SHAPE}`,
  dehydrateOptions: {
    shouldDehydrateQuery: worthStoring,
    // Writes are never stored (#65), as on the web. A stored write comes back after a restart with
    // no function to send it (only queries are rebuilt), so it could only fail later, unseen. And a
    // write must not be replayed on its own: a Campus Virtual change runs only from a tap behind a
    // confirmation, checked against a fresh read, and resending a deadline could add it twice. A
    // write made with no connection fails at once and says so, and the student taps again.
    shouldDehydrateMutation: () => false,
  },
}

/**
 * Whether a query goes into the stored copy: while it has data, also after a refetch failed (being
 * offline is exactly when the copy is needed; checking `status === 'success'` dropped a query from
 * it after one failed refetch, #58), and only for a week after it was last loaded, so storing it
 * again and again can't keep old data alive. Same rule as the web app (web #65). `asStored` then
 * stores it as the success its data was.
 */
export function worthStoring(query: Query): boolean {
  return (
    query.state.data !== undefined &&
    Date.now() - query.state.dataUpdatedAt < OFFLINE_FOR_MS &&
    STORED_ROOTS.has(String(query.queryKey[0]))
  )
}

/** Removes the stored copy of the cache (on sign-out, with `queryClient.clear()`). */
export async function forgetStoredCache(): Promise<void> {
  await persister.removeClient()
}

/**
 * A query stored after a failed refetch is stored as the success its data came from: no error, no
 * failure count. Restored with `status: 'error'` and an error that JSON turned into a plain object,
 * it would show "couldn't refresh" on a launch where nothing failed, miss every `instanceof` check
 * (an expired Campus Virtual connection read as a plain failure), and fail `isSuccess` checks that
 * have data to show. It also keeps error bodies out of the stored copy.
 */
function asStored(client: PersistedClient): PersistedClient {
  const queries = client.clientState.queries.map((query) =>
    query.state.status === 'error'
      ? {
          ...query,
          state: {
            ...query.state,
            status: 'success' as const,
            error: null,
            fetchFailureCount: 0,
            fetchFailureReason: null,
          },
        }
      : query,
  )
  return { ...client, clientState: { ...client.clientState, queries } }
}

/**
 * `maxAge` only looks at when the whole copy was saved: a query is also dropped when its own data
 * is more than a week old, so a copy saved late in a query's week doesn't stretch it to two.
 */
function asRestored(client: PersistedClient): PersistedClient {
  const queries = client.clientState.queries.filter(
    (query) => Date.now() - query.state.dataUpdatedAt < OFFLINE_FOR_MS,
  )
  // A copy saved before #65 may still hold a write: never restored, it could only fail unseen.
  return { ...client, clientState: { ...client.clientState, queries, mutations: [] } }
}
