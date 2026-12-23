import { useInfiniteQuery, useQuery } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { completionKey, read, retryOnce } from '@/campusVirtual/api'

type Schemas = components['schemas']
export type Database = Schemas['CampusVirtualDatabase']
export type Field = Schemas['CampusVirtualDatabaseField']
export type Entry = Schemas['CampusVirtualDatabaseEntry']
export type EntryValue = Schemas['CampusVirtualDatabaseValue']
export type ValueInput = Schemas['CampusVirtualDatabaseValueInput']

const databaseKey = (cmid: number) => ['campusVirtual', 'database', cmid] as const
const entriesKey = (cmid: number) => ['campusVirtual', 'database', cmid, 'entries'] as const

export const readDatabase = (cmid: number, signal?: AbortSignal) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/databases/{cmid}', { params: { path: { cmid } }, signal }),
    ),
  )

/** A database: its fields, whether the student can add an entry, and how many they have. */
export function useDatabase(cmid: number, { enabled }: { enabled: boolean }) {
  return useQuery<Database>({
    queryKey: databaseKey(cmid),
    enabled,
    retry: retryOnce,
    queryFn: ({ signal }) => readDatabase(cmid, signal),
  })
}

/** Its entries, 20 at a time. */
export function useEntries(cmid: number, { enabled }: { enabled: boolean }) {
  return useInfiniteQuery({
    queryKey: entriesKey(cmid),
    enabled,
    retry: retryOnce,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/databases/{cmid}/entries', {
            params: { path: { cmid }, query: { page: pageParam } },
            signal,
          }),
        ),
      ),
    getNextPageParam: (last) => (last.page * last.perPage < last.total ? last.page + 1 : undefined),
  })
}

/** Adds an entry, for good: CampusPulse can't change or remove it. */
export async function addEntry(cmid: number, values: ValueInput[]) {
  await read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/databases/{cmid}/entries', {
        params: { path: { cmid } },
        body: { values, confirm: true },
      }),
    ),
  )
}

/** After an entry was added: everything about it is read again. */
export function added(database: Database) {
  void queryClient.invalidateQueries({ queryKey: databaseKey(database.cmid) })
  void queryClient.invalidateQueries({ queryKey: completionKey(database.courseId) })
}
