import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, StyleSheet, TextInput, View, type ScrollView } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '@/api/client'
import { seedText } from '@/activity/assign/staging'
import { htmlToText, sameWords, wasEdited } from '@/activity/html'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { Composer } from '@/components/Composer'
import { Dialog } from '@/components/Dialog'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/Icon'
import { SavedNotice } from '@/components/SavedNotice'
import { openLink } from '@/components/openLink'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar, useSnackbarOffset } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { Waiting } from '@/components/Waiting'
import { useConnected } from '@/courses/api'
import { useFileLinks } from '@/files/links'
import {
  deletePost,
  editPost,
  replyTo,
  useDiscussion,
  type Discussion,
  type Draft,
  type Post,
} from '@/forums/api'
import { AttachButton, Attachments } from '@/forums/Attachments'
import { PostCard } from '@/forums/PostCard'
import { usePosting } from '@/forums/usePosting'
import { isPlainHtml, trimLines } from '@/html/plain'
import { useSeen } from '@/notifications/useSeen'
import { color, radius, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'

/**
 * A forum discussion (`/discussion/<id>`, `mobile-d/05` §5.2): its posts, oldest first, replies one
 * level in, deeper ones there too with whom they answer. It opens at the first new post. Reply is
 * docked over the keyboard: to the discussion, or to the post whose Reply was pressed; editing one's
 * own post happens there too. Opening it marks its posts read on Campus Virtual.
 */
export default function DiscussionScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const params = useLocalSearchParams<{ id: string; name?: string }>()
  const id = Number(params.id)
  const { connected, status } = useConnected()
  // Reading it marks its posts read: not while another screen (an attachment) covers it.
  const shown = useIsFocused()
  const discussion = useDiscussion(id, { enabled: connected && id > 0 && shown })
  const data = discussion.data
  const [openedAt] = useState(() => Date.now())
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))
  const gone = discussion.error instanceof ApiError && discussion.error.status === 404

  if (data)
    return (
      <Posts
        key={data.id}
        discussion={data}
        query={discussion}
        current={discussion.dataUpdatedAt >= openedAt}
        onBack={back}
      />
    )
  return (
    <Frame title={params.name ?? t('forum.discussion')} onBack={back}>
      {gone ? (
        <EmptyState icon="forum" title={t('forum.discussionGone')} />
      ) : discussion.isError || (!connected && !status.isPending) ? (
        <Banner
          tone="error"
          title={t('activity.loadFailed')}
          action={
            <Button
              label={t('activity.retry')}
              variant="text"
              onPress={() => void (connected ? discussion.refetch() : status.refetch())}
            />
          }
        >
          {t('activity.loadFailedAbout')}
        </Banner>
      ) : (
        <Waiting label={t('forum.loadingDiscussion')} style={styles.posts}>
          <Skeleton style={styles.skFirst} />
          <Skeleton style={styles.skReply} />
          <Skeleton style={styles.skReply} />
        </Waiting>
      )}
    </Frame>
  )
}

/** The screen before the discussion is in. */
function Frame({
  title,
  onBack,
  children,
}: {
  title: string
  onBack: () => void
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  return (
    <View style={styles.screen}>
      <View style={[styles.content, { paddingTop: insets.top + BAR + space.sm }]}>{children}</View>
      <TopAppBar title={title} onBack={onBack} backLabel={t('nav.back')} />
    </View>
  )
}

/** The composer's height at rest, for the snackbar over it. */
const COMPOSER = 64

/** What the composer writes: a reply to a post, or a change to one's own. */
type Writing = { mode: 'reply' | 'edit'; post: Post }

const draftKey = (mode: Writing['mode'], post: Post | undefined) => `post-${mode}-${post?.id ?? 0}`

function Posts({
  discussion,
  query,
  current,
  onBack,
}: {
  discussion: Discussion
  query: ReturnType<typeof useDiscussion>
  /** Read since it was opened: what the phone kept from last time can't say what is new. */
  current: boolean
  onBack: () => void
}) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const snackbar = useSnackbar()
  useSeen(`discussion:${discussion.id}`)
  // Over the composer.
  useSnackbarOffset(discussion.canReply ? COMPOSER : 0)
  const bar = useAppBarScroll()
  const now = useNow().getTime()
  const page = useRef<ScrollView>(null)
  const field = useRef<TextInput>(null)
  const [refreshing, setRefreshing] = useState(false)
  // Which posts were new when it opened: reading them marks them read, so a later answer won't say.
  const [firstNew, setFirstNew] = useState<number | null>(null)
  const unread = current ? discussion.posts.find((post) => post.isNew && !post.own) : undefined
  if (firstNew === null && unread) setFirstNew(unread.id)
  const [writing, setWriting] = useState<Writing | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState<{ post: Post; step: 1 | 2; busy: boolean } | null>(null)
  const [asked, setAsked] = useState(false)
  // A post the phone can't edit without losing its formatting (the dialog keeps it as it closes).
  const [formatted, setFormatted] = useState(0)
  const [explaining, setExplaining] = useState(false)
  const [highlight, setHighlight] = useState<number | null>(null)

  const posts = discussion.posts
  const first = posts[0]
  const byId = new Map(posts.map((post) => [post.id, post]))
  const photos = useFileLinks(
    posts.flatMap((post) => (post.authorPhoto ? [post.authorPhoto.fileId] : [])),
  )
  const newFrom = posts.findIndex((post) => post.id === firstNew)
  const newCount = newFrom < 0 ? 0 : posts.filter((post, i) => i >= newFrom && !post.own).length

  const about = writing?.post ?? first
  const editing = writing?.mode === 'edit'
  // A draft for each post it answers or changes, kept on the phone.
  const posting = usePosting(draftKey(editing ? 'edit' : 'reply', about), {
    canAttach: discussion.canAttach && !editing,
    maxAttachments: discussion.maxAttachments,
    maxBytes: discussion.maxBytes,
  })

  const start = (next: Writing | null) => {
    setWriting(next)
    posting.setFailure(null)
    // After the menu's window has gone: a field focused under it gets no keyboard.
    if (next) setTimeout(() => field.current?.focus(), 150)
  }
  const send = async () => {
    setConfirming(false)
    if (!about) return
    const before = new Set(posts.map((post) => post.id))
    // This very reply: another of the student's own can be new here too (an older copy, another try).
    const mine = (d: Discussion, draft: Draft) =>
      d.posts.find(
        (p) =>
          p.own &&
          !before.has(p.id) &&
          p.parentId === about.id &&
          sameWords(htmlToText(p.html), draft.message),
      )
    let sent: Draft | null = null
    const fresh = await posting.send(
      (draft) => {
        sent = draft
        return editing ? editPost(about.id, draft.message) : replyTo(about.id, draft)
      },
      // The same change again does no harm; the same reply again would be there twice.
      editing
        ? {
            again: true,
            landed: async (draft) => {
              const { data } = await query.refetch({ throwOnError: true })
              const now = data?.posts.find((p) => p.id === about.id)
              const made =
                now &&
                wasEdited(htmlToText(now.html), htmlToText(about.html), trimLines(draft.message))
              if (made === null) throw new Error('this edit cannot be told from the old text')
              return data && made ? data : null
            },
          }
        : {
            landed: async (draft) => {
              sent = draft
              const again = await query.refetch({ throwOnError: true })
              return again.data && mine(again.data, draft) ? again.data : null
            },
          },
    )
    if (!fresh) return
    setWriting(null)
    field.current?.blur()
    if (fresh === 'unread') {
      snackbar(t('assign.written'))
      return void query.refetch()
    }
    snackbar(t(editing ? 'forum.edited' : 'forum.posted'))
    const added = editing ? about.id : sent && mine(fresh, sent)?.id
    if (added) setHighlight(added)
  }

  const remove = async () => {
    if (!deleting) return
    setDeleting({ ...deleting, busy: true })
    try {
      const { gone } = await deletePost(deleting.post, discussion)
      snackbar(t('forum.deleted'))
      if (gone) onBack()
    } catch {
      snackbar(t('forum.deleteFailed'))
      // It may be gone all the same (an answer lost on the way): show what Campus Virtual has.
      void query.refetch()
    }
    setAsked(false)
  }

  const refresh = async () => {
    setRefreshing(true)
    await query.refetch().catch(() => undefined)
    setRefreshing(false)
  }

  /** Brings a post into view, under the bar (the first new one, the one just posted). */
  const show = (y: number, animated: boolean) =>
    page.current?.scrollTo({ y: Math.max(0, y - insets.top - BAR - space.lg), animated })
  // It moves to the first new post by itself once, unless the student already moved the page.
  const [placed, setPlaced] = useState(false)

  return (
    <View style={styles.screen}>
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={-insets.bottom}
        style={styles.screen}
      >
        <Animated.ScrollView
          ref={page as never}
          onScroll={bar.onScroll}
          onScrollBeginDrag={() => setPlaced(true)}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + BAR + space.sm,
              paddingBottom: discussion.canReply ? space.xl : insets.bottom + space.xxl,
            },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              progressViewOffset={insets.top + BAR}
              colors={[color.primary]}
              progressBackgroundColor={color.surfaceContainerHigh}
            />
          }
        >
          <Text style={[type.headlineS, styles.ink, styles.title]} accessibilityRole="header">
            {discussion.name}
          </Text>
          <SavedNotice query={query} />
          {discussion.mustPostToSeeReplies ? <Banner tone="info">{t('forum.qanda')}</Banner> : null}
          {!discussion.canReply && discussion.kind !== 'news' ? (
            <View style={styles.locked}>
              <Icon name="lock" size={18} color={color.onSurfaceVariant} />
              <Text style={[type.bodyM, styles.muted]}>{t('forum.locked')}</Text>
            </View>
          ) : null}
          {posts.map((post, i) => {
            const parent = post.parentId !== null ? byId.get(post.parentId) : undefined
            return (
              <View
                key={post.id}
                style={i > 0 && styles.reply}
                onLayout={(e) => {
                  const { y } = e.nativeEvent.layout
                  if (post.id === firstNew && i > 0 && !placed) {
                    setPlaced(true)
                    show(y, false)
                  } else if (post.id === highlight) show(y, true)
                }}
              >
                {post.id === firstNew && i > 0 ? (
                  <View style={styles.divider}>
                    <View style={styles.rule} />
                    <Text style={[type.labelL, styles.primary]} accessibilityRole="header">
                      {t('forum.newPosts', { count: newCount })}
                    </Text>
                    <View style={styles.rule} />
                  </View>
                ) : null}
                <PostCard
                  post={post}
                  isNew={newFrom >= 0 && i >= newFrom && !post.own}
                  photo={post.authorPhoto ? photos.get(post.authorPhoto.fileId) : undefined}
                  replyingTo={parent && parent.id !== first?.id ? parent.authorName : null}
                  courseId={discussion.courseId}
                  cvUrl={discussion.cvUrl}
                  now={now}
                  highlighted={highlight === post.id}
                  selected={writing?.post.id === post.id}
                  onReply={() => start({ mode: 'reply', post })}
                  onEdit={() => {
                    if (!isPlainHtml(post.html)) {
                      setFormatted(post.id)
                      setExplaining(true)
                      return
                    }
                    // From the post's text, unless a change to it was already under way.
                    seedText(draftKey('edit', post), htmlToText(post.html))
                    start({ mode: 'edit', post })
                  }}
                  onDelete={() => {
                    setDeleting({ post, step: 1, busy: false })
                    setAsked(true)
                  }}
                />
              </View>
            )
          })}
        </Animated.ScrollView>
        {about && (discussion.canReply || editing) ? (
          <Composer
            ref={field}
            label={editing ? t('forum.editLabel') : t('forum.replyLabel')}
            value={posting.message}
            onChange={posting.setMessage}
            onSend={() => (posting.problem ? undefined : setConfirming(true))}
            sendLabel={
              editing ? t('forum.saveEdit') : t('forum.postTo', { forum: discussion.forumName })
            }
            sendIcon={editing ? 'check' : 'send'}
            canSend={posting.problem === null}
            sending={posting.sending}
            leading={
              discussion.canAttach && !editing ? (
                <AttachButton
                  onPick={(source) => void posting.attach(source)}
                  disabled={posting.sending}
                />
              ) : null
            }
            context={
              writing
                ? {
                    icon: editing ? 'edit' : 'reply',
                    text: editing
                      ? t('forum.editingPost')
                      : t('forum.replyingTo', { name: writing.post.authorName }),
                    onClose: () => {
                      if (editing) posting.setMessage('')
                      start(null)
                    },
                    closeLabel: t('forum.cancel'),
                  }
                : null
            }
            note={posting.failure ?? (posting.message.trim() ? posting.problem : null)}
            noteTone={posting.failure ? 'error' : 'plain'}
          >
            <Attachments
              files={posting.files}
              maxBytes={discussion.maxBytes}
              onRemove={posting.remove}
              disabled={posting.sending}
            />
          </Composer>
        ) : null}
      </KeyboardAvoidingView>
      <TopAppBar
        title={discussion.forumName}
        scrollY={bar.scrollY}
        onBack={onBack}
        backLabel={t('nav.back')}
        actions={
          <IconButton
            icon="openInNew"
            label={t('activity.openOnCv')}
            onPress={() => openLink(discussion.cvUrl)}
          />
        }
      />
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        icon={editing ? 'edit' : 'forum'}
        title={
          editing
            ? t('forum.confirmEdit')
            : t('forum.confirmReply', { forum: discussion.forumName })
        }
        actions={
          <>
            <Button label={t('forum.cancel')} variant="text" onPress={() => setConfirming(false)} />
            <Button
              label={editing ? t('forum.saveEdit') : t('forum.post')}
              variant="text"
              onPress={() => void send()}
            />
          </>
        }
      >
        {editing ? t('forum.confirmEditBody') : t('forum.confirmBody')}
      </Dialog>
      <Dialog
        open={explaining}
        onClose={() => setExplaining(false)}
        icon="edit"
        title={t('forum.formattedTitle')}
        actions={
          <>
            <Button label={t('forum.cancel')} variant="text" onPress={() => setExplaining(false)} />
            <Button
              label={t('activity.openOnCv')}
              variant="text"
              onPress={() => {
                setExplaining(false)
                openLink(new URL(`post.php?edit=${formatted}`, discussion.cvUrl).toString())
              }}
            />
          </>
        }
      >
        {t('forum.formattedBody')}
      </Dialog>
      <Dialog
        open={asked}
        onClose={() => setAsked(false)}
        busy={deleting?.busy}
        icon="delete"
        title={deleting?.step === 2 ? t('forum.deleteSure') : t('forum.deleteTitle')}
        actions={
          <>
            <Button
              label={t('forum.cancel')}
              variant="text"
              disabled={deleting?.busy}
              onPress={() => setAsked(false)}
            />
            <Button
              label={deleting?.step === 2 ? t('forum.delete') : t('forum.continue')}
              variant="textDanger"
              loading={deleting?.busy}
              onPress={() => {
                if (deleting?.step === 1) setDeleting({ ...deleting, step: 2 })
                else void remove()
              }}
            />
          </>
        }
      >
        {deleting?.step === 2
          ? t('forum.deleteFinal')
          : deleting?.post.parentId === null
            ? t('forum.deleteDiscussionBody')
            : t('forum.deleteBody')}
      </Dialog>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg, gap: space.sm },
  title: { paddingHorizontal: space.xs, paddingBottom: space.sm },
  posts: { gap: space.sm },
  reply: { marginLeft: space.lg },
  locked: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 4 },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  rule: { flex: 1, height: 1, backgroundColor: color.primary, opacity: 0.4 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  primary: { color: color.primary },
  skFirst: { height: 160, borderRadius: radius.lgInc },
  skReply: { height: 96, borderRadius: radius.lgInc, marginLeft: space.lg },
})
