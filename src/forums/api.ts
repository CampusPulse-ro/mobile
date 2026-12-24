/**
 * Campus Virtual's forums and announcements through CampusPulse's API. Every key is under
 * `campusVirtual`, so a new connection drops them and the offline copy keeps the last answers.
 *
 * **Opening a discussion marks its posts read** on Campus Virtual (Sebastian's decision), so only
 * the discussion's own screen may call `useDiscussion`: a list, Today or a background read mustn't.
 */
import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query'

import { afterWrite, api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import { htmlToText, sameWords } from '@/activity/html'
import type { components } from '@/api/schema'
import type { StagedFile } from '@/activity/assign/staging'
import { appendFiles, coursesKey, read, retryOnce } from '@/campusVirtual/api'
import { copyThenNow } from '@/campusVirtual/keptCopy'
import { textToHtml } from '@/html/plain'

type Schemas = components['schemas']
export type Forum = Schemas['CampusVirtualForum']
export type DiscussionSummary = Schemas['CampusVirtualDiscussionSummary']
export type DiscussionPage = Schemas['CampusVirtualDiscussionPage']
export type Discussion = Schemas['CampusVirtualDiscussion']
export type Post = Schemas['CampusVirtualPost']
export type Announcements = Schemas['CampusVirtualAnnouncements']
export type Announcement = Schemas['CampusVirtualAnnouncement']

export const forumKey = (cmid: number) => ['campusVirtual', 'forum', cmid] as const
export const discussionsKey = (cmid: number) => ['campusVirtual', 'discussions', cmid] as const
export const discussionKey = (id: number) => ['campusVirtual', 'discussion', id] as const
const newsKey = ['campusVirtual', 'announcements'] as const
export const announcementsKey = (courseId: number | null) => [...newsKey, courseId ?? 0] as const

/** A forum: its kind, its intro, and what the student may do there. */
export function useForum(cmid: number, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: forumKey(cmid),
    queryFn: ({ signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/forums/{cmid}', { params: { path: { cmid } }, signal }),
        ),
      ),
    enabled,
    staleTime: 60_000,
    retry: retryOnce,
  })
}

/** Its discussions, 20 at a time: pinned first, then by the latest post. */
export function useDiscussions(cmid: number, { enabled = true }: { enabled?: boolean } = {}) {
  return useInfiniteQuery({
    queryKey: discussionsKey(cmid),
    queryFn: ({ pageParam, signal }): Promise<DiscussionPage> =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/forums/{cmid}/discussions', {
            params: { path: { cmid }, query: { page: pageParam } },
            signal,
          }),
        ),
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.more ? last.page + 1 : undefined),
    enabled,
    staleTime: 60_000,
    retry: retryOnce,
  })
}

/** Reading or writing a discussion changes what is new elsewhere. */
function newsChanged(forumCmid: number) {
  void queryClient.invalidateQueries({ queryKey: discussionsKey(forumCmid) })
  void announcementsChanged()
  void queryClient.invalidateQueries({ queryKey: coursesKey })
}

const readDiscussion = (id: number, signal?: AbortSignal) =>
  read(async () => {
    const discussion = unwrap(
      await api.GET('/me/campus-virtual/discussions/{discussionId}', {
        params: { path: { discussionId: id } },
        signal,
      }),
    )
    if (discussion.newCount > 0) newsChanged(discussion.forumCmid)
    return discussion
  })

/** A discussion's posts, oldest first. **Marks them read**: only for the screen that shows them. */
export function useDiscussion(id: number, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: discussionKey(id),
    queryFn: ({ signal }) => readDiscussion(id, signal),
    enabled,
    staleTime: 30_000,
    retry: retryOnce,
  })
}

/** From the API's kept copy (`fresh` false: at once), or read on Campus Virtual now. */
const readNews = (courseId: number | null, fresh: boolean, signal: AbortSignal) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/announcements', {
        params: { query: { course: courseId ?? undefined, fresh } },
        signal,
      }),
    ),
  )

/** The announcements forums' latest posts, of one course or of all of them, newest first. */
export function useAnnouncements(
  courseId: number | null,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: announcementsKey(courseId),
    queryFn: ({ signal }) =>
      copyThenNow(
        (fresh) => readNews(courseId, fresh, signal),
        (copy) => queryClient.setQueryData(announcementsKey(courseId), copy),
      ),
    enabled,
    staleTime: 5 * 60_000,
    retry: retryOnce,
  })
}

/** Pull to refresh: what is on the screen is read on Campus Virtual now, the rest when it opens. */
export async function refreshAnnouncements() {
  // One on its way may be answered with the older copy.
  await queryClient.cancelQueries({ queryKey: newsKey })
  await queryClient.invalidateQueries({ queryKey: newsKey, refetchType: 'none' })
  const shown = queryClient.getQueryCache().findAll({ queryKey: newsKey, type: 'active' })
  await Promise.all(
    shown.map(({ queryKey }) => {
      const courseId = Number(queryKey[newsKey.length]) || null
      return queryClient.fetchQuery({
        queryKey: announcementsKey(courseId),
        queryFn: ({ signal }) => readNews(courseId, true, signal),
        staleTime: 0,
        retry: retryOnce,
      })
    }),
  )
}

/** One was announced, or read: the API's copy already has that. */
export const announcementsChanged = () => queryClient.invalidateQueries({ queryKey: newsKey })

/** "Mark all as read", of one course or of every one. */
export async function markAnnouncementsRead(courseId: number | null) {
  const feed = await afterWrite(() =>
    read(async () =>
      unwrap(
        await api.POST('/me/campus-virtual/announcements/read', {
          params: { query: { course: courseId ?? undefined } },
        }),
      ),
    ),
  )
  if (feed) queryClient.setQueryData(announcementsKey(courseId), feed)
  void announcementsChanged()
  void queryClient.invalidateQueries({ queryKey: coursesKey })
}

/** What a post is written with: plain text (a paragraph per line) and the files staged with it. */
export interface Draft {
  subject?: string
  message: string
  groupId?: number | null
  files: StagedFile[]
}

function formOf(draft: Draft): FormData {
  const form = new FormData()
  if (draft.subject !== undefined) form.append('subject', draft.subject)
  form.append('message', textToHtml(draft.message))
  if (draft.groupId) form.append('groupId', String(draft.groupId))
  if (draft.files.length > 0) {
    form.append(
      'files',
      JSON.stringify(draft.files.map((f) => ({ name: f.name, bytes: f.size ?? 0 }))),
    )
    appendFiles(form, draft.files)
  }
  return form
}
const asForm = (body: unknown) => body as FormData

/** The discussion after a write (the API read it again), and the lists it changes. */
function written(discussion: Discussion) {
  queryClient.setQueryData(discussionKey(discussion.id), discussion)
  newsChanged(discussion.forumCmid)
  return discussion
}

export async function startDiscussion(cmid: number, draft: Draft) {
  return written(
    await read(async () =>
      unwrap(
        await api.POST('/me/campus-virtual/forums/{cmid}/discussions', {
          params: { path: { cmid } },
          body: formOf(draft) as never,
          bodySerializer: asForm,
        }),
      ),
    ),
  )
}

/**
 * The student's own discussion with this subject and text, started since `since` (`serverNow`): did one sent
 * without an answer land? The list doesn't say whose they are, so the ones that could be it are read.
 */
export async function justStarted(cmid: number, draft: Draft, since: number) {
  const page = await read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/forums/{cmid}/discussions', {
        params: { path: { cmid }, query: { page: 0 } },
      }),
    ),
  )
  newsChanged(cmid)
  // Campus Virtual's clock may be a little behind our server's.
  const like = page.discussions.filter(
    (d) =>
      sameWords(d.name, draft.subject ?? '') &&
      d.createdAt &&
      Date.parse(d.createdAt) > since - 2 * 60_000,
  )
  for (const { id } of like) {
    const discussion = await readDiscussion(id)
    const first = discussion.posts[0]
    if (first?.own && sameWords(htmlToText(first.html), draft.message)) return discussion
  }
  return null
}

export async function replyTo(postId: number, draft: Draft) {
  return written(
    await read(async () =>
      unwrap(
        await api.POST('/me/campus-virtual/posts/{postId}/replies', {
          params: { path: { postId } },
          body: formOf(draft) as never,
          bodySerializer: asForm,
        }),
      ),
    ),
  )
}

/** Edits one of the student's posts while Campus Virtual allows it. */
export async function editPost(postId: number, message: string) {
  return written(
    await read(async () =>
      unwrap(
        await api.PATCH('/me/campus-virtual/posts/{postId}', {
          params: { path: { postId } },
          body: { message: textToHtml(message), subject: null },
        }),
      ),
    ),
  )
}

/** Deletes one of the student's posts; a discussion's first one takes the discussion with it. */
export async function deletePost(post: Post, discussion: Discussion): Promise<{ gone: boolean }> {
  const answer = await afterWrite(() =>
    read(async () =>
      unwrap(
        await api.DELETE('/me/campus-virtual/posts/{postId}', {
          params: { path: { postId: post.id } },
        }),
      ),
    ),
  )
  if (!answer) {
    newsChanged(discussion.forumCmid)
    void queryClient.invalidateQueries({ queryKey: discussionKey(discussion.id) })
    return { gone: discussion.posts[0]?.id === post.id }
  }
  if (answer.discussion) written(answer.discussion)
  else {
    queryClient.removeQueries({ queryKey: discussionKey(discussion.id) })
    newsChanged(discussion.forumCmid)
  }
  return { gone: answer.discussionDeleted }
}

export type DiscussionPages = InfiniteData<DiscussionPage>
