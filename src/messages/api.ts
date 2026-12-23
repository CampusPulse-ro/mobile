import {
  focusManager,
  onlineManager,
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
} from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

import { afterWrite, api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { read, retryOnce } from '@/campusVirtual/api'

type Schemas = components['schemas']
export type Conversation = Schemas['ChatConversation']
export type ConversationPage = Schemas['ChatConversationPage']
export type ConversationDetail = Schemas['ChatConversationDetail']
export type Message = Schemas['ChatMessage']
export type Person = Schemas['ChatPerson']
export type PersonDetail = Schemas['ChatPersonDetail']
export type ContactRequest = Schemas['ChatContactRequest']
export type Unread = Schemas['CampusVirtualUnread']

/** Moodle's limit for one message: 4096 bytes of UTF-8 (not characters). */
export const MAX_MESSAGE_BYTES = 4096
export const messageBytes = (text: string) => new TextEncoder().encode(text).length

const root = 'campusVirtual'
export type ConversationFilter = 'all' | 'unread' | 'starred'
const conversationsKey = (filter: ConversationFilter) => [root, 'conversations', filter] as const
const everyConversationsKey = [root, 'conversations'] as const
const conversationKey = (id: string) => [root, 'conversation', id] as const
const personKey = (userId: string) => [root, 'person', Number(userId)] as const
const contactRequestsKey = [root, 'contactRequests'] as const
export const unreadKey = [root, 'unread'] as const

type Lists = InfiniteData<ConversationPage>
type Loaded = InfiniteData<ConversationDetail>

/** The conversations, 50 a page, the latest activity first. */
export function useConversations(filter: ConversationFilter, { enabled }: { enabled: boolean }) {
  return useInfiniteQuery({
    queryKey: conversationsKey(filter),
    enabled,
    retry: retryOnce,
    initialPageParam: 0,
    getNextPageParam: (last: ConversationPage, pages) => (last.more ? pages.length : undefined),
    queryFn: ({ pageParam, signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/conversations', {
            params: { query: { filter, page: pageParam } },
            signal,
          }),
        ),
      ),
  })
}

const readPage = (id: string, page: number, signal?: AbortSignal) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/conversations/{conversationId}', {
        params: { path: { conversationId: Number(id) }, query: { page } },
        signal,
      }),
    ),
  )

/**
 * A conversation and its messages, 20 a page: page 0 is the latest, page 1 the 20 before. Pages
 * come newest first in `data.pages`; each page's messages are oldest first.
 */
export function useConversation(id: string | null, { enabled }: { enabled: boolean }) {
  return useInfiniteQuery({
    queryKey: conversationKey(id ?? ''),
    enabled: enabled && id !== null,
    retry: retryOnce,
    // Kept as it was read; `useLatest` brings what came since, one page instead of all of them.
    staleTime: Infinity,
    initialPageParam: 0,
    getNextPageParam: (last: ConversationDetail, pages) => (last.more ? pages.length : undefined),
    queryFn: ({ pageParam, signal }) => readPage(id ?? '', pageParam, signal),
  })
}

/**
 * Reads an open conversation's latest page again: at once when `stale` (it opened from the phone's
 * copy), when the app comes back to the front or online, and on `refresh`.
 */
export function useLatest(id: string | null, { stale }: { stale: boolean }) {
  const [failed, setFailed] = useState(false)
  const running = useRef(false)
  const refresh = useCallback(async () => {
    if (id === null || running.current) return
    running.current = true
    try {
      await readLatest(id)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      running.current = false
    }
  }, [id])
  const asked = useRef(false)
  useEffect(() => {
    if (id === null || !stale || asked.current) return
    asked.current = true
    void refresh()
  }, [id, stale, refresh])
  useEffect(() => {
    const again = (on: boolean) => {
      if (on) void refresh()
    }
    const stop = [focusManager.subscribe(again), onlineManager.subscribe(again)]
    return () => stop.forEach((unsubscribe) => unsubscribe())
  }, [refresh])
  return { failed, refresh }
}

/** Every loaded message, oldest first, once each. */
export function messagesOf(data: Loaded | undefined): Message[] {
  const seen = new Set<string>()
  const all: Message[] = []
  for (const page of [...(data?.pages ?? [])].reverse())
    for (const message of page.messages)
      if (!seen.has(message.id)) {
        seen.add(message.id)
        all.push(message)
      }
  // Moodle orders by the second only: within one, its pages can come shuffled.
  const at = (m: Message) => (m.sentAt ? Date.parse(m.sentAt) : 0)
  return all.sort((a, b) => at(a) - at(b) || Number(a.id) - Number(b.id))
}

/** The messages of a conversation as the app last read them. */
export const knownMessages = (id: string | null): Message[] =>
  id === null ? [] : messagesOf(queryClient.getQueryData<Loaded>(conversationKey(id)))

/** The conversation's latest page, read again, becomes page 0; the older ones stay. */
function putLatest(detail: ConversationDetail) {
  queryClient.setQueryData<Loaded>(conversationKey(detail.conversation.id), (old) => {
    const known = new Set(messagesOf(old).map((m) => m.id))
    // More arrived than a page holds: what lies between isn't loaded, so the older ones go (they
    // load again on the way up).
    const gap = detail.more && !detail.messages.some((m) => known.has(m.id))
    if (!old || gap) return { pages: [detail], pageParams: [0] }
    // Messages that slid off page 0 since page 1 was read stay where they were seen.
    const kept = new Set(detail.messages.map((m) => m.id))
    const slid = (old.pages[0]?.messages ?? []).filter((m) => !kept.has(m.id))
    const [, next, ...rest] = old.pages
    const older = next ? [{ ...next, messages: [...next.messages, ...slid] }, ...rest] : []
    return { ...old, pages: [detail, ...older] }
  })
  patchConversation(detail.conversation)
  // The person's card knows their conversation from now on (their first message just made it).
  const { kind, members, id } = detail.conversation
  if (kind === 'private' && members[0])
    queryClient.setQueryData<PersonDetail>(personKey(members[0].id), (old) =>
      old && old.conversationId !== id ? { ...old, conversationId: id } : old,
    )
}

/** One conversation as it is now, in every list that has it. */
function patchConversation(conversation: Conversation) {
  queryClient.setQueriesData<Lists>(
    { queryKey: everyConversationsKey },
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          conversations: page.conversations.map((c) =>
            c.id === conversation.id ? conversation : c,
          ),
        })),
      },
  )
}

/** The same in the conversation's own pages. */
function patchDetail(id: string, change: (conversation: Conversation) => Conversation) {
  queryClient.setQueryData<Loaded>(
    conversationKey(id),
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((page) => ({ ...page, conversation: change(page.conversation) })),
      },
  )
}

/** The lists and the badge again: something changed in them. */
export function refreshLists() {
  void queryClient.invalidateQueries({ queryKey: everyConversationsKey })
  void queryClient.invalidateQueries({ queryKey: contactRequestsKey })
  void queryClient.invalidateQueries({ queryKey: unreadKey })
}

/** A conversation as the app last read it: its own page, else a list's row. */
export function cachedConversation(match: (c: Conversation) => boolean): Conversation | null {
  const lists = queryClient
    .getQueriesData<Lists>({ queryKey: everyConversationsKey })
    .flatMap(([, data]) => data?.pages ?? [])
    .flatMap((page) => page.conversations)
  return lists.find(match) ?? null
}

/** Reads a conversation's latest page again (after a message without an answer; while it is open). */
export async function readLatest(id: string): Promise<ConversationDetail> {
  const detail = await readPage(id, 0)
  putLatest(detail)
  return detail
}

/** Sends; answers the conversation's latest page. */
export async function sendMessage(conversationId: string, text: string) {
  const detail = await read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/conversations/{conversationId}/messages', {
        params: { path: { conversationId: Number(conversationId) } },
        body: { text },
      }),
    ),
  )
  putLatest(detail)
  refreshLists()
  return detail
}

/** The first message to a person, which makes the conversation. */
export async function startConversation(userId: string, text: string) {
  const detail = await read(async () =>
    unwrap(await api.POST('/me/campus-virtual/conversations', { body: { userId, text } })),
  )
  putLatest(detail)
  refreshLists()
  return detail
}

/** The conversation with a person, if there is one by now (read from their card). */
export async function conversationIdOf(userId: string): Promise<string | null> {
  const detail = await read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/people/{userId}', {
        params: { path: { userId: Number(userId) } },
      }),
    ),
  )
  queryClient.setQueryData(personKey(userId), detail)
  return detail.conversationId
}

/**
 * When the conversation is shown (Sebastian's decision): read on Campus Virtual too. The lists and
 * the badge follow at once.
 */
export async function markConversationRead(conversation: Conversation) {
  if (conversation.unread === 0) return
  await afterWrite(() =>
    read(async () =>
      unwrap(
        await api.POST('/me/campus-virtual/conversations/{conversationId}/read', {
          params: { path: { conversationId: Number(conversation.id) } },
        }),
      ),
    ),
  )
  patchConversation({ ...conversation, unread: 0 })
  patchDetail(conversation.id, (c) => ({ ...c, unread: 0 }))
  queryClient.setQueryData<Unread>(
    unreadKey,
    (old) => old && { ...old, messages: Math.max(0, old.messages - 1) },
  )
}

/** Star or mute (on: `PUT`, off: `DELETE`); answers the conversation. */
export async function setConversationFlag(
  conversation: Conversation,
  flag: 'star' | 'mute',
  on: boolean,
) {
  const params = { params: { path: { conversationId: Number(conversation.id) } } }
  const path =
    flag === 'star'
      ? ('/me/campus-virtual/conversations/{conversationId}/star' as const)
      : ('/me/campus-virtual/conversations/{conversationId}/mute' as const)
  const answer = (await afterWrite(() =>
    read(async () => unwrap(on ? await api.PUT(path, params) : await api.DELETE(path, params))),
  )) ?? { ...conversation, [flag === 'star' ? 'starred' : 'muted']: on }
  patchConversation(answer)
  patchDetail(conversation.id, () => answer)
  if (flag === 'star') void queryClient.invalidateQueries({ queryKey: conversationsKey('starred') })
  return answer
}

/** Deletes the conversation for the student only. */
export async function deleteConversation(id: string) {
  await afterWrite(() =>
    read(async () =>
      unwrap(
        await api.DELETE('/me/campus-virtual/conversations/{conversationId}', {
          params: { path: { conversationId: Number(id) } },
        }),
      ),
    ),
  )
  queryClient.setQueriesData<Lists>(
    { queryKey: everyConversationsKey },
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          conversations: page.conversations.filter((c) => c.id !== id),
        })),
      },
  )
  queryClient.setQueriesData<PersonDetail>({ queryKey: [root, 'person'] }, (old) =>
    old && old.conversationId === id ? { ...old, conversationId: null } : old,
  )
  queryClient.removeQueries({ queryKey: conversationKey(id) })
  refreshLists()
}

/** People who share a course, teaching staff first (`q` from 2 letters). */
export function usePeople(q: string, { enabled }: { enabled: boolean }) {
  const query = q.trim()
  return useQuery({
    // Not under 'campusVirtual': a search isn't kept on the phone.
    queryKey: ['people', query],
    enabled: enabled && query.length >= 2,
    staleTime: 5 * 60_000,
    retry: retryOnce,
    queryFn: ({ signal }) =>
      read(
        async () =>
          unwrap(
            await api.GET('/me/campus-virtual/people', { params: { query: { q: query } }, signal }),
          ).people,
      ),
  })
}

/** A person's card after a write about them; null: it was made, and the card has to be read again. */
function putPerson(userId: string, detail: PersonDetail | null) {
  if (detail) queryClient.setQueryData(personKey(userId), detail)
  else void queryClient.invalidateQueries({ queryKey: personKey(userId) })
  void queryClient.invalidateQueries({ queryKey: everyConversationsKey })
  if (detail?.conversationId) void readLatest(detail.conversationId).catch(() => undefined)
}

/** Answers whether they are blocked now: Moodle doesn't block those who may message anyone. */
export async function setBlocked(userId: string, blocked: boolean): Promise<boolean> {
  const params = { params: { path: { userId: Number(userId) } } }
  const detail = await afterWrite(() =>
    read(async () =>
      unwrap(
        blocked
          ? await api.PUT('/me/campus-virtual/people/{userId}/block', params)
          : await api.DELETE('/me/campus-virtual/people/{userId}/block', params),
      ),
    ),
  )
  putPerson(userId, detail)
  return detail?.person.blocked ?? blocked
}

export function useContactRequests({ enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: contactRequestsKey,
    enabled,
    retry: retryOnce,
    queryFn: ({ signal }) =>
      read(async () => unwrap(await api.GET('/me/campus-virtual/contact-requests', { signal }))),
  })
}

export async function sendContactRequest(userId: string) {
  const detail = await afterWrite(() =>
    read(async () =>
      unwrap(await api.POST('/me/campus-virtual/contact-requests', { body: { userId } })),
    ),
  )
  putPerson(userId, detail)
}

export async function answerContactRequest(userId: string, accept: boolean) {
  const params = { params: { path: { userId: Number(userId) } } }
  const detail = await afterWrite(() =>
    read(async () =>
      unwrap(
        accept
          ? await api.POST('/me/campus-virtual/contact-requests/{userId}/accept', params)
          : await api.POST('/me/campus-virtual/contact-requests/{userId}/decline', params),
      ),
    ),
  )
  queryClient.setQueryData<ContactRequest[]>(contactRequestsKey, (old) =>
    old?.filter((request) => request.from.id !== userId),
  )
  putPerson(userId, detail)
}

/**
 * The badges: unread conversations and notifications, from the API's last look at Campus Virtual (no
 * call there). Read every minute while the app is in front; it also tells the API the student is
 * here, so it looks more often.
 */
export function useUnread({ enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: unreadKey,
    enabled,
    staleTime: 20_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: retryOnce,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/campus-virtual/unread', { signal })),
  })
}

/**
 * Calls back when the API found something new: either badge rose (a muted conversation only raises
 * the messages one; a conversation already unread only the notifications one).
 */
export function useArrivals({ enabled }: { enabled: boolean }, onArrival: () => void) {
  const { messages, notifications } = useUnread({ enabled }).data ?? {}
  const last = useRef({ messages, notifications })
  const latest = useRef(onArrival)
  useEffect(() => {
    latest.current = onArrival
  })
  useEffect(() => {
    const before = last.current
    last.current = { messages, notifications }
    const rose = (now?: number, then?: number) =>
      now !== undefined && then !== undefined && now > then
    if (rose(messages, before.messages) || rose(notifications, before.notifications))
      latest.current()
  }, [messages, notifications])
}
