import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
} from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { unreadKey, type Unread } from '@/messages/api'

type Schemas = components['schemas']
export type NotificationItem = Schemas['NotificationItem']
export type NotificationKind = Schemas['NotificationKind']
export type NotificationSettings = Schemas['NotificationSettingsBody']
type Page = Schemas['NotificationPage']
type Loaded = InfiniteData<Page>

const inboxKey = ['me', 'notifications'] as const
const settingsKey = ['me', 'notificationSettings'] as const

const inbox = infiniteQueryOptions({
  queryKey: inboxKey,
  initialPageParam: null as string | null,
  getNextPageParam: (last: Page) => (last.more ? last.items.at(-1)?.id : undefined),
  queryFn: async ({ pageParam, signal }) =>
    unwrap(
      await api.GET('/me/notifications', {
        params: { query: { before: pageParam ?? undefined } },
        signal,
      }),
    ),
})

/** CampusPulse's inbox: 50 a page, newest first; kept 90 days. */
export const useInbox = () => useInfiniteQuery(inbox)

/** Something new came: the inbox and the badges are behind. */
export function refreshInbox() {
  void queryClient.invalidateQueries({ queryKey: inboxKey })
  void queryClient.invalidateQueries({ queryKey: unreadKey })
}

/** Marks some items read (or all); the inbox and the bell follow at once. */
export async function markNotificationsRead(which: { ids: string[] } | 'all') {
  const all = which === 'all'
  if (!all && which.ids.length === 0) return
  unwrap(
    await api.POST('/me/notifications/read', {
      body: all ? { ids: [], all: true } : { ids: which.ids, all: false },
    }),
  )
  const ids = all ? null : new Set(which.ids)
  queryClient.setQueryData<Loaded>(
    inboxKey,
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          items: page.items.map((item) =>
            !item.read && (ids === null || ids.has(item.id)) ? { ...item, read: true } : item,
          ),
        })),
      },
  )
  queryClient.setQueryData<Unread>(unreadKey, (old) =>
    old && all ? { ...old, notifications: 0 } : old,
  )
  void queryClient.invalidateQueries({ queryKey: unreadKey })
}

/**
 * The student is looking at `target` (`conversation:7`): its items in the inbox are read. The first
 * page is read for that when the bell says something is unread.
 */
export async function markAboutRead(target: string) {
  if (!queryClient.getQueryData<Unread>(unreadKey)?.notifications) return
  const { pages } = await queryClient.fetchInfiniteQuery({ ...inbox, staleTime: 60_000 })
  await markNotificationsRead({
    ids: pages
      .flatMap((page) => page.items)
      .filter((item) => !item.read && item.target === target)
      .map((item) => item.id),
  })
}

/** Which kinds are pushed to the student's phones (the inbox keeps every kind). */
export function useNotificationSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/notification-settings', { signal })),
  })
}

/** Saves the switches: shown at once, put back when the save fails. */
export async function saveNotificationSettings(next: NotificationSettings) {
  const before = queryClient.getQueryData<NotificationSettings>(settingsKey)
  await queryClient.cancelQueries({ queryKey: settingsKey })
  queryClient.setQueryData(settingsKey, next)
  try {
    queryClient.setQueryData(
      settingsKey,
      unwrap(await api.PUT('/me/notification-settings', { body: next })),
    )
  } catch (error) {
    queryClient.setQueryData(settingsKey, before)
    throw error
  }
}
