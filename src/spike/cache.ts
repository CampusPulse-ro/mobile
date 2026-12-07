/**
 * S5: TanStack Query's per-query persister on expo-sqlite's key-value store, one row per query,
 * so a large course page never blocks the timetable from being saved (AsyncStorage on Android
 * caps the database at 6 MB and a row at about 2 MB).
 */
import { QueryClient } from '@tanstack/react-query'
import { experimental_createQueryPersister } from '@tanstack/react-query-persist-client'
import { Directory, File, Paths } from 'expo-file-system'
import { SQLiteStorage } from 'expo-sqlite/kv-store'

export const DB_NAME = 'spike-cache.db'
export const storage = new SQLiteStorage(DB_NAME)
/** expo-sqlite's store plus `entries`, which TanStack's gc and bulk restore need. */
const adapter = {
  getItem: (key: string) => storage.getItemAsync(key),
  setItem: (key: string, value: string) => storage.setItemAsync(key, value),
  removeItem: async (key: string) => {
    await storage.removeItemAsync(key)
  },
  entries: async () => {
    const keys = await storage.getAllKeysAsync()
    const out: [string, string][] = []
    for (const k of keys) {
      const v = await storage.getItemAsync(k)
      if (v != null) out.push([k, v])
    }
    return out
  },
}
export const persister = experimental_createQueryPersister({
  storage: adapter,
  maxAge: 7 * 24 * 60 * 60_000,
  buster: 'spike-1',
  prefix: 'q',
})

/** The size of the cache database and its write-ahead log, bytes. */
export function dbBytes(): number {
  const dir = new Directory(Paths.document, 'SQLite')
  let total = 0
  for (const name of [DB_NAME, `${DB_NAME}-wal`, `${DB_NAME}-shm`]) {
    const f = new File(dir, name)
    if (f.exists) total += f.size ?? 0
  }
  return total
}

const word = (i: number) =>
  ['testing', 'mutation', 'report', 'lab', 'kinematics', 'design', 'review', 'unit'][i % 8]
const html = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `<p>${word(i)} ${word(i * 3)} ${word(i * 7)} of the course, part ${i}.</p>`,
  ).join('')

/** A course page the size of a busy UPT course: 14 sections, about 200 activities and files. */
export function fakeCourse(id: number) {
  return {
    id,
    name: `Course ${id}`,
    sections: Array.from({ length: 14 }, (_, s) => ({
      id: s,
      name: `Week ${s + 1}`,
      summary: html(6),
      modules: Array.from({ length: 14 }, (_, m) => ({
        cmid: id * 10000 + s * 100 + m,
        modname: ['resource', 'assign', 'page', 'folder', 'url', 'quiz', 'forum'][m % 7],
        name: `${word(m)} ${word(s)} ${m}`,
        description: html(3),
        contents: Array.from({ length: m % 3 }, (_, f) => ({
          filename: `file-${s}-${m}-${f}.pdf`,
          filesize: 120000 + f,
          mimetype: 'application/pdf',
          timemodified: 1765000000 + f,
        })),
        completion: { state: m % 2, tracking: 1 },
      })),
    })),
  }
}

export function fakeTimetable() {
  return Array.from({ length: 120 }, (_, i) => ({
    date: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
    startsAt: '10:00:00',
    endsAt: '12:00:00',
    subject: `Subject ${i % 10}`,
    shortName: `S${i % 10}`,
    kinds: ['lab'],
    room: 'B528A',
  }))
}

/** Writes the timetable, settings and 12 courses through the persister; returns ms and bytes. */
export async function seed(): Promise<{ ms: number; bytes: number; json: number }> {
  const t0 = Date.now()
  const client = new QueryClient()
  let json = 0
  const put = async (key: unknown[], data: unknown) => {
    client.setQueryData(key, data)
    json += JSON.stringify(data).length
    await persister.persistQueryByKey(key, client)
  }
  await put(['me', 'timetable', '2026-11-30', '2026-12-27'], fakeTimetable())
  await put(['me', 'settings'], { studyGroup: { id: 'g', name: '2.1' } })
  for (let c = 1; c <= 12; c++) await put(['campusVirtual', 'course', c], fakeCourse(c))
  return { ms: Date.now() - t0, bytes: dbBytes(), json }
}

/**
 * Reads the timetable back the way a screen does on a cold start: a fresh client, the query with
 * the persister, whose network call never answers; the stored copy is what comes back.
 */
export async function restoreTimetable(): Promise<{ ms: number; found: boolean }> {
  const t0 = Date.now()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  try {
    const data = await client.fetchQuery({
      queryKey: ['me', 'timetable', '2026-11-30', '2026-12-27'],
      queryFn: () => Promise.reject(new Error('offline')),
      persister: persister.persisterFn as never,
      staleTime: Infinity,
    })
    return { ms: Date.now() - t0, found: Array.isArray(data) }
  } catch {
    return { ms: Date.now() - t0, found: false }
  }
}

export async function restoreAll(): Promise<{ ms: number; queries: number }> {
  const t0 = Date.now()
  const client = new QueryClient()
  await persister.restoreQueries(client)
  return { ms: Date.now() - t0, queries: client.getQueryCache().getAll().length }
}

/** Started at module load: the first thing a cold start can show from disk. */
const launched = Date.now()
export const coldStart = restoreTimetable().then((r) => {
  const ms = Date.now() - launched
  console.log('SPIKE S5 cold', ms, JSON.stringify(r))
  return { ...r, sinceJsStart: ms }
})
