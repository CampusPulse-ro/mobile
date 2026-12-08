/**
 * Where the query cache is kept on the phone: one SQLite row per query (expo-sqlite's key-value
 * store), `q-<queryHash>` → `{ buster, queryKey, dataUpdatedAt, data }`. Shared by the query
 * client (src/api/queryClient.ts) and the home-screen widget, which reads the timetable from it.
 */
import type { QueryKey } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { SQLiteStorage } from 'expo-sqlite/kv-store'

/** How long a stored answer stays usable offline: a week covers a long weekend without signal. */
export const OFFLINE_FOR_MS = 7 * 24 * 60 * 60_000

/** Bump when a stored query's data changes shape, so an old copy is never read. */
const CACHE_SHAPE = 3
export const BUSTER = `${Constants.expoConfig?.version ?? ''}:${CACHE_SHAPE}`
export const PREFIX = 'q-'

export const cacheStorage = new SQLiteStorage('query-cache.db')

export interface StoredQuery {
  buster: string
  queryKey: QueryKey
  dataUpdatedAt: number
  data: unknown
}

/** A stored row if it is current (this app version, under a week old); a stale one is removed. */
export async function readStored(queryHash: string): Promise<StoredQuery | null> {
  const key = PREFIX + queryHash
  try {
    const text = await cacheStorage.getItemAsync(key)
    if (text == null) return null
    const value = JSON.parse(text) as StoredQuery
    if (value.buster !== BUSTER || Date.now() - value.dataUpdatedAt > OFFLINE_FOR_MS) {
      await cacheStorage.removeItemAsync(key)
      return null
    }
    return value
  } catch {
    await cacheStorage.removeItemAsync(key).catch(() => undefined)
    return null
  }
}

/** Every current stored row whose key starts with `prefix` (the widget: `['me', 'timetable']`). */
export async function readStoredUnder(prefix: readonly string[]): Promise<StoredQuery[]> {
  const keys = await cacheStorage.getAllKeysAsync().catch(() => [] as string[])
  const out: StoredQuery[] = []
  for (const key of keys) {
    if (!key.startsWith(PREFIX)) continue
    const row = await readStored(key.slice(PREFIX.length))
    if (row && prefix.every((part, i) => row.queryKey[i] === part)) out.push(row)
  }
  return out
}
