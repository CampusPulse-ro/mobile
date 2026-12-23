import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, Pressable, StyleSheet, View, type TextInput } from 'react-native'
import { KeyboardStickyView } from 'react-native-keyboard-controller'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { setText, useStage } from '@/activity/assign/staging'
import { ApiError } from '@/api/client'
import { useOnline } from '@/api/online'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { Composer } from '@/components/Composer'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/Icon'
import { MenuButton, type MenuItem } from '@/components/Menu'
import { SavedNotice } from '@/components/SavedNotice'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar, useSnackbarOffset } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { BAR, TopAppBar } from '@/components/TopAppBar'
import { Waiting } from '@/components/Waiting'
import { useConnected, usePerson } from '@/courses/api'
import { useFileLinks } from '@/files/links'
import {
  cachedConversation,
  markConversationRead,
  MAX_MESSAGE_BYTES,
  messageBytes,
  messagesOf,
  setConversationFlag,
  useArrivals,
  useConversation,
  useLatest,
  type Conversation,
} from '@/messages/api'
import { CantWrite } from '@/messages/CantWrite'
import { ChatAvatar } from '@/messages/ChatAvatar'
import { ConfirmDialog, type Confirming } from '@/messages/Confirm'
import { MessageList, type MessageListHandle } from '@/messages/MessageList'
import {
  chatKeyOf,
  firstUnread,
  otherOf,
  personChatKey,
  rowsOf,
  useContextLine,
  useConversationName,
  usePersonLine,
} from '@/messages/model'
import { useOpenChat } from '@/messages/openChat'
import { discard, reconcile, send, tryAgain, useOutbox, type Recipient } from '@/messages/outbox'
import { PeopleSheet } from '@/messages/PeopleSheet'
import { mayAsk, neverAsk, TurnOnCard } from '@/notifications/TurnOnCard'
import { useSeen } from '@/notifications/useSeen'
import { color, radius, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'

/** The counter shows from here on. */
const COUNT_FROM = MAX_MESSAGE_BYTES - 400
/** How far back it looks for where the unread ones start (20 messages a page). */
const UNREAD_PAGES = 6

/**
 * A conversation (`mobile-d/05` §5.3): `/conversation/<id>`, or `/conversation/dm-<userId>` for a
 * person, who may not have written with the student yet. Messages by day and by run, at the New line
 * where the unread ones start, else at the end; older ones load above. Opening it marks it read on
 * Campus Virtual (Sebastian's decision). Sending asks nothing: the button names the recipient.
 */
export default function ConversationScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const params = useLocalSearchParams<{ id: string; name?: string }>()
  const userId = /^dm-(\d+)$/.exec(params.id ?? '')?.[1] ?? null
  const [known] = useState(() =>
    userId ? cachedConversation((c) => otherOf(c)?.id === userId) : null,
  )
  const { connected, status } = useConnected()
  const person = usePerson(userId && connected ? Number(userId) : null)
  const id = userId ? (person.data?.conversationId ?? known?.id ?? null) : (params.id ?? null)
  const query = useConversation(id, { enabled: connected })
  const [openedAt] = useState(() => Date.now())
  const back = () => (router.canGoBack() ? router.back() : router.replace('/messages'))

  const conversation =
    query.data?.pages[0]?.conversation ?? (id ? cachedConversation((c) => c.id === id) : null)
  const other = conversation ? otherOf(conversation) : (person.data?.person ?? null)
  const ready = query.data !== undefined || (id === null && person.data !== undefined)
  const problem = query.error ?? person.error
  const gone = problem instanceof ApiError && problem.status === 404
  const nameOf = useConversationName()
  const name = conversation ? nameOf(conversation) : (other?.fullName ?? params.name ?? '')

  if (ready && !(gone && !query.data))
    return (
      <Chat
        // A person's first message makes the conversation: the same screen goes on.
        key={params.id}
        conversation={conversation}
        other={other}
        name={name}
        query={query}
        current={query.dataUpdatedAt >= openedAt}
        onBack={back}
        onChanged={() => void person.refetch()}
      />
    )
  return (
    <Frame name={name} onBack={back}>
      {gone ? (
        <EmptyState icon="chat" title={t('msg.gone')} />
      ) : problem || (!connected && !status.isPending) ? (
        <Banner
          tone="error"
          title={t('activity.loadFailed')}
          action={
            <Button
              label={t('activity.retry')}
              variant="text"
              onPress={() => {
                if (!connected) void status.refetch()
                else if (id) void query.refetch()
                else void person.refetch()
              }}
            />
          }
        >
          {t('activity.loadFailedAbout')}
        </Banner>
      ) : (
        <Waiting label={t('msg.loading')} style={styles.skeletons}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} style={[styles.skBubble, i % 2 === 1 && styles.skMine]} />
          ))}
        </Waiting>
      )}
    </Frame>
  )
}

/** The screen before the messages are in. */
function Frame({
  name,
  onBack,
  children,
}: {
  name: string
  onBack: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  return (
    <View style={styles.screen}>
      <View style={[styles.frame, { paddingTop: insets.top + BAR + space.sm }]}>{children}</View>
      <TopAppBar title={name || t('msg.title')} onBack={onBack} backLabel={t('nav.back')} />
    </View>
  )
}

function Chat({
  conversation,
  other,
  name,
  query,
  current,
  onBack,
  onChanged,
}: {
  conversation: Conversation | null
  other: ReturnType<typeof otherOf>
  name: string
  query: ReturnType<typeof useConversation>
  /** Read since it was opened: what the phone kept can't say what is new. */
  current: boolean
  onBack: () => void
  /** Something about the person changed (blocked, a contact request). */
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation()
  const snackbar = useSnackbar()
  const now = useNow().getTime()
  const contextOf = useContextLine()
  const personLine = usePersonLine()
  const online = useOnline()

  const messages = useMemo(() => messagesOf(query.data), [query.data])
  const key = conversation ? chatKeyOf(conversation) : other ? personChatKey(other.id) : null
  const to: Recipient = {
    key: key ?? '',
    conversationId: conversation?.id ?? null,
    userId: other?.id ?? null,
    name,
  }
  const pending = useOutbox(key)
  useOpenChat(key, conversation?.id ?? null)
  useSeen(conversation ? `conversation:${conversation.id}` : null)
  const draftKey = `chat-${key}`
  const text = useStage(draftKey).text ?? ''
  const [confirming, setConfirming] = useState<Confirming | null>(null)
  const [people, setPeople] = useState(false)
  const field = useRef<TextInput>(null)

  // --- read: on Campus Virtual too, and again when something arrives while it is open ---
  const unread = conversation?.unread ?? 0
  useEffect(() => {
    const read = () => {
      if (current && conversation && unread > 0 && navigation.isFocused())
        void markConversationRead(conversation).catch(() => undefined)
    }
    read()
    return navigation.addListener('focus', read)
  }, [current, conversation, unread, navigation])

  // What arrived since: read again when it opens from the phone's copy, comes back to the front or
  // online, or when the API found something new (maybe here).
  const id = conversation?.id
  const { failed, refresh } = useLatest(id ?? null, { stale: !current })
  useArrivals({ enabled: true }, () => void refresh())

  // A message that seemed not to go, and is there after all.
  useEffect(() => {
    if (key && current) reconcile(key, messages)
  }, [key, current, messages])

  // --- the list ---
  // Kept from the first answer: opening it reads them, so a later one won't say which were new.
  const [fresh, setFresh] = useState<{ count: number; until: string } | null>(null)
  const last = messages[messages.length - 1]?.id
  if (fresh === null && current && unread > 0 && last) setFresh({ count: unread, until: last })
  const complete = !query.hasNextPage
  const newFrom = useMemo(
    () => (fresh ? firstUnread(messages, fresh.count, fresh.until, complete) : null),
    [messages, fresh, complete],
  )
  // More unread ones than the first page has: the pages up to where they start.
  const { fetchNextPage, isFetchingNextPage } = query
  const loaded = query.data?.pages.length ?? 0
  useEffect(() => {
    if (fresh && newFrom === null && !complete && !isFetchingNextPage && loaded < UNREAD_PAGES)
      void fetchNextPage()
  }, [fresh, newFrom, complete, isFetchingNextPage, loaded, fetchNextPage])
  const rows = useMemo(() => rowsOf(messages, newFrom, complete), [messages, newFrom, complete])
  const list = useRef<MessageListHandle>(null)
  const [away, setAway] = useState(false)
  const newestId = messages[messages.length - 1]?.id ?? null
  const [seen, setSeen] = useState(newestId)
  if (!away && seen !== newestId) setSeen(newestId)
  const seenAt = messages.findIndex((m) => m.id === seen)
  const below = away && seenAt >= 0 ? messages.slice(seenAt + 1).filter((m) => !m.own).length : 0

  // Read out what arrives from the others while it is open.
  const said = useRef(newestId)
  const newestMessage = messages[messages.length - 1]
  useEffect(() => {
    if (!newestMessage || said.current === newestMessage.id) return
    const first = said.current === null
    said.current = newestMessage.id
    if (first || newestMessage.own || !current) return
    const author = conversation?.members.find((m) => m.id === newestMessage.authorId)?.fullName
    AccessibilityInfo.announceForAccessibility(
      t('msg.incoming', { name: author ?? name, text: newestMessage.text }),
    )
  }, [newestMessage, current, conversation, name, t])

  // --- writing ---
  // After the first message sent: notifications when they answer. Not now is for good.
  const [offering, setOffering] = useState(false)
  const bytes = messageBytes(text)
  const tooLong = bytes > MAX_MESSAGE_BYTES
  const recipientName = conversation?.kind === 'self' ? t('msg.yourself') : name
  const submit = () => {
    const message = text.trim()
    if (!message || tooLong || !online || !key) return
    setText(draftKey, null)
    send(to, message)
    void mayAsk().then((may) => {
      if (may) setOffering(true)
    })
    list.current?.toEnd()
  }

  const flag = async (which: 'star' | 'mute') => {
    if (!conversation) return
    const on = which === 'star' ? !conversation.starred : !conversation.muted
    const words =
      which === 'star'
        ? t(on ? 'msg.starred' : 'msg.unstarred')
        : t(on ? 'msg.muted' : 'msg.unmuted')
    try {
      const after = await setConversationFlag(conversation, which, on)
      snackbar(words, {
        label: t('msg.undo'),
        onPress: () =>
          void setConversationFlag(after, which, !on).catch(() => snackbar(t('msg.failed'))),
      })
    } catch {
      snackbar(t('msg.failed'))
    }
  }

  const photo = conversation?.photo ?? other?.photo ?? null
  const photos = useFileLinks(photo ? [photo.fileId] : [])
  const context = conversation ? contextOf(conversation) : other ? personLine(other) : null
  const under = [context, other?.online ? t('person.online') : null].filter(Boolean).join(' · ')
  const menu: MenuItem[] = [
    ...(conversation
      ? [
          {
            icon: conversation.muted ? ('notifications' as const) : ('notificationsOff' as const),
            label: conversation.muted ? t('msg.unmute') : t('msg.mute'),
            onPress: () => void flag('mute'),
          },
        ]
      : []),
    ...(conversation?.kind === 'group'
      ? [{ icon: 'groups' as const, label: t('msg.membersMenu'), onPress: () => setPeople(true) }]
      : other
        ? [{ icon: 'person' as const, label: t('msg.about'), onPress: () => setPeople(true) }]
        : []),
    ...(other
      ? [
          {
            icon: 'block' as const,
            label: other.blocked ? t('msg.unblock') : t('msg.block'),
            onPress: () => setConfirming(other.blocked ? 'unblock' : 'block'),
          },
        ]
      : []),
    ...(conversation
      ? [
          {
            icon: 'delete' as const,
            label: t('msg.delete'),
            onPress: () => setConfirming('delete'),
          },
        ]
      : []),
  ]
  const canWrite =
    (!other ||
      (!other.blocked &&
        !other.deleted &&
        other.canMessage &&
        (!other.requiresContact || other.isContact))) &&
    (conversation?.canSend ?? true)

  const [composer, setComposer] = useState(0)
  useSnackbarOffset(Math.max(0, composer - insets.bottom))

  return (
    <View style={styles.screen}>
      <View style={[styles.fill, { paddingTop: insets.top + BAR }]}>
        {offering && conversation?.kind !== 'self' ? (
          <View style={styles.notice}>
            <TurnOnCard
              why={t('notif.whyReply', { name })}
              onLater={() => {
                setOffering(false)
                neverAsk()
              }}
            />
          </View>
        ) : null}
        {failed || !online ? (
          <View style={styles.notice}>
            <SavedNotice
              query={{
                data: query.data,
                dataUpdatedAt: query.dataUpdatedAt,
                isError: failed,
                isFetching: query.isFetching,
                refetch: refresh,
              }}
            />
          </View>
        ) : null}
        {/* Always there: it has to know the keyboard's height when the first message comes. */}
        <MessageList
          ref={list}
          rows={rows}
          pending={pending}
          conversation={conversation}
          name={name}
          now={now}
          bottomInset={insets.bottom}
          hasOlder={!complete}
          loadingOlder={query.isFetchingNextPage}
          onOlder={() => void fetchNextPage()}
          onAway={setAway}
          onTryAgain={(pendingId) => tryAgain(to, pendingId)}
          onDiscard={(pendingId) => discard(to.key, pendingId)}
        />
        {rows.length + pending.length === 0 ? (
          <View style={styles.empty} pointerEvents="none">
            <ChatAvatar
              name={name}
              kind={conversation?.kind}
              url={photo ? photos.get(photo.fileId) : undefined}
              fileId={photo?.fileId}
              size={72}
            />
            <Text style={[type.bodyL, styles.muted, styles.centred]}>
              {conversation?.kind === 'self' ? t('msg.selfEmpty') : t('msg.noneYet', { name })}
            </Text>
          </View>
        ) : null}
      </View>
      {/* Over the list's end by the chip's height: Android gives no touches to what sticks out. */}
      <KeyboardStickyView
        offset={{ closed: 0, opened: insets.bottom }}
        style={styles.foot}
        pointerEvents="box-none"
      >
        {below > 0 ? (
          <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.belowBox}>
            <Pressable
              accessibilityRole="button"
              onPress={() => list.current?.toEnd()}
              style={({ pressed }) => [styles.below, pressed && styles.pressed]}
            >
              <Text style={[type.labelL, styles.belowText]}>
                {t('msg.newBelow', { count: below })}
              </Text>
              <Icon name="keyboardArrowDown" size={18} color={color.onPrimaryContainer} />
            </Pressable>
          </Animated.View>
        ) : null}
        <View onLayout={(e) => setComposer(e.nativeEvent.layout.height)}>
          {canWrite ? (
            <Composer
              ref={field}
              label={t('msg.placeholder', { name: recipientName })}
              value={text}
              onChange={(value) => setText(draftKey, value === '' ? null : value)}
              onSend={submit}
              sendLabel={t('msg.send', { name: recipientName })}
              canSend={text.trim() !== '' && !tooLong && online}
              note={
                tooLong
                  ? t('msg.tooLong', { over: bytes - MAX_MESSAGE_BYTES })
                  : text.trim() && !online
                    ? t('msg.needsConnection')
                    : bytes >= COUNT_FROM
                      ? t('msg.bytesLeft', { left: MAX_MESSAGE_BYTES - bytes })
                      : null
              }
              noteTone={tooLong ? 'error' : 'plain'}
            />
          ) : (
            <CantWrite other={other} name={name} onAsk={setConfirming} />
          )}
        </View>
      </KeyboardStickyView>
      <TopAppBar
        title={name}
        onBack={onBack}
        backLabel={t('nav.back')}
        center={
          <Pressable
            style={styles.who}
            disabled={!other && conversation?.kind !== 'group'}
            onPress={() => setPeople(true)}
            accessibilityRole={other || conversation?.kind === 'group' ? 'button' : 'header'}
            accessibilityLabel={[name, under].filter(Boolean).join(', ')}
          >
            <ChatAvatar
              name={name}
              kind={conversation?.kind}
              url={photo ? photos.get(photo.fileId) : undefined}
              fileId={photo?.fileId}
              online={other?.online === true}
              size={36}
            />
            <View style={styles.fill}>
              <Text style={[type.titleM, styles.ink]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {name}
              </Text>
              {under ? (
                <Text
                  style={[type.labelM, styles.muted]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                >
                  {under}
                </Text>
              ) : null}
            </View>
          </Pressable>
        }
        actions={
          <>
            {conversation ? (
              <IconButton
                icon={conversation.starred ? 'starFill' : 'star'}
                label={conversation.starred ? t('msg.unstar') : t('msg.star')}
                tint={conversation.starred ? color.primary : undefined}
                onPress={() => void flag('star')}
              />
            ) : null}
            {menu.length > 0 ? <MenuButton label={t('msg.more')} items={menu} /> : null}
          </>
        }
      />
      <ConfirmDialog
        what={confirming}
        conversation={conversation}
        other={other}
        name={name}
        onClose={() => setConfirming(null)}
        onDone={(what) => {
          if (what === 'delete') onBack()
          else onChanged()
        }}
      />
      <PeopleSheet
        open={people}
        conversation={conversation}
        other={other}
        onClose={() => setPeople(false)}
      />
    </View>
  )
}

/** Room for "2 new messages" over the composer. */
const CHIP = 48
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  fill: { flex: 1 },
  frame: { flex: 1, paddingHorizontal: space.lg },
  notice: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  empty: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
    paddingHorizontal: space.xxl,
  },
  centred: { textAlign: 'center' },
  foot: { marginTop: -CHIP, paddingTop: CHIP },
  belowBox: { position: 'absolute', top: 0, alignSelf: 'center' },
  below: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.full,
    backgroundColor: color.primaryContainer,
    elevation: 3,
  },
  belowText: { color: color.onPrimaryContainer },
  pressed: { opacity: 0.8 },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  skeletons: { gap: space.md },
  skBubble: { height: 44, width: '60%', borderRadius: radius.lgInc },
  skMine: { alignSelf: 'flex-end' },
})
