import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  focusManager,
  notifyManager,
  onlineManager,
  QueryClient,
  type Query,
  type QueryFunctionContext,
  type QueryKey,
} from '@tanstack/react-query'
import { AppState, Platform } from 'react-native'

import {
  BUSTER,
  cacheStorage as storage,
  OFFLINE_FOR_MS,
  PREFIX,
  readStored as read,
  readStoredUnder,
  type StoredQuery as Stored,
} from './cacheStore'

/**
 * The cache is also kept on the phone, one row per query in SQLite (`cacheStore.ts`), so the last
 * loaded timetable and deadlines show with no connection, or on UPT Wi-Fi, whose firewall blocks
 * our API. One row per query: Android's AsyncStorage caps a row at about 2 MB and the whole
 * database at 6 MB, which a year of courses would pass, and then nothing would be saved any more.
 * Only answers the student could see anyway are stored, never a token. A row expires a week after
 * its data was loaded and when the app version changes; signing out removes them all
 * (`forgetStoredCache`).
 */
const STORED_ROOTS = new Set(['me', 'semester', 'timetable', 'campusVirtual'])

/** Whether a query belongs in the stored copy (its key's first part). */
function stored(query: Pick<Query, 'queryKey'>): boolean {
  return STORED_ROOTS.has(String(query.queryKey[0]))
}

/**
 * A query's persister: with no data in memory yet, it answers from the stored copy (and refetches
 * at once when that copy is stale), so a screen shows what it had on a cold start before any
 * request returns. Otherwise it runs the query.
 */
async function restoreThenFetch<T>(
  queryFn: (context: QueryFunctionContext) => T | Promise<T>,
  context: QueryFunctionContext,
  query: Query,
): Promise<T> {
  if (stored(query) && query.state.data === undefined) {
    const hit = await read(query.queryHash)
    if (hit) {
      notifyManager.schedule(() => {
        query.setState({ dataUpdatedAt: hit.dataUpdatedAt })
        // Its failure is the query's error state.
        if (query.isStale()) void query.fetch().catch(() => undefined)
      })
      return hit.data as T
    }
  }
  return queryFn(context)
}

/** One cache for the whole app; provided in the root layout. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // One retry for a flaky phone network, then show the error state with a way to try again.
      retry: 1,
      staleTime: 30_000,
      // Kept in memory as long as it's kept on disk.
      gcTime: OFFLINE_FOR_MS,
      persister: restoreThenFetch,
      // Run once even offline, so the stored copy is read; retries then wait for a connection.
      networkMode: 'offlineFirst',
    },
    // A write runs at once even when TanStack thinks the phone is offline: without a connection it
    // fails and the screen says so, instead of waiting, unseen, in a queue that isn't kept (#65).
    // Writes are never stored either (#65): only queries are.
    mutations: { networkMode: 'always' },
  },
})

/**
 * Every new answer of a stored query is written (a fetch or `setQueryData`), as the success its
 * data is: a failed refetch never overwrites the copy, which is exactly what offline needs (#58).
 */
const pending = new Map<string, ReturnType<typeof setTimeout>>()
const writeListeners = new Set<(key: QueryKey) => void>()
/** After an answer was written to the phone's copy (the home-screen widget reads it there). */
export function onStored(listener: (key: QueryKey) => void) {
  writeListeners.add(listener)
  return () => {
    writeListeners.delete(listener)
  }
}
queryClient.getQueryCache().subscribe((event) => {
  if (event.type !== 'updated' || event.action.type !== 'success') return
  const query = event.query
  if (!stored(query) || query.state.data === undefined) return
  // Several updates in a row (a refetch right after a restore) are written once.
  clearTimeout(pending.get(query.queryHash))
  pending.set(
    query.queryHash,
    setTimeout(() => {
      pending.delete(query.queryHash)
      const value: Stored = {
        buster: BUSTER,
        queryKey: query.queryKey,
        dataUpdatedAt: query.state.dataUpdatedAt,
        data: query.state.data,
      }
      void storage
        .setItemAsync(PREFIX + query.queryHash, JSON.stringify(value))
        .then(() => writeListeners.forEach((listener) => listener(query.queryKey)))
        .catch(() => undefined)
    }, 300),
  )
})

// React Native has no window focus: tell TanStack Query when the app comes back to the
// foreground, so stale data refreshes on resume. Set up once, with the client.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (status) => focusManager.setFocused(status === 'active'))
}

/**
 * Online state from Android's network callbacks (expo-network), so queries pause offline and
 * resume when the phone reconnects, and "offline" can be told apart from "our API unreachable".
 * Loaded lazily: an app binary without the module (before 0.2.0) keeps TanStack's default.
 */
void import('expo-network')
  .then((Network) => {
    const apply = (state: { isConnected?: boolean | null; isInternetReachable?: boolean | null }) =>
      onlineManager.setOnline(state.isConnected !== false && state.isInternetReachable !== false)
    void Network.getNetworkStateAsync().then(apply, () => undefined)
    Network.addNetworkStateListener(apply)
  })
  .catch(() => undefined)

/** Raised when everything stored is dropped, at sign-out. */
let student = 0

/**
 * Puts what is stored under `root` into memory, with its age. A query that may not ask anything
 * (`enabled: false`) doesn't look for its stored copy by itself.
 */
export async function showStored(root: string): Promise<void> {
  const whose = student
  const rows = await readStoredUnder([root])
  // Signed out meanwhile: they are someone else's.
  if (whose !== student) return
  for (const row of rows) {
    const query = queryClient.getQueryCache().build(queryClient, { queryKey: row.queryKey })
    if (query.state.data === undefined)
      query.setState({ data: row.data, dataUpdatedAt: row.dataUpdatedAt, status: 'success' })
  }
}

/** Removes every stored answer (on sign-out, with `queryClient.clear()`). */
export async function forgetStoredCache(): Promise<void> {
  student++
  for (const timer of pending.values()) clearTimeout(timer)
  pending.clear()
  await storage.clearAsync()
}

/**
 * Drops expired or out-of-date rows (another app version), once per launch, off the startup path;
 * and the single-entry AsyncStorage copy versions before 0.2.0 kept.
 */
export async function tidyStoredCache(): Promise<void> {
  await AsyncStorage.removeItem('campuspulse.queryCache').catch(() => undefined)
  const keys = await storage.getAllKeysAsync().catch(() => [] as string[])
  for (const key of keys) if (key.startsWith(PREFIX)) await read(key.slice(PREFIX.length))
}
