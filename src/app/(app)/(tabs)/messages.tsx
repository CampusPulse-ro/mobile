import { useRouter } from 'expo-router'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useConnectNotice } from '@/campusVirtual/ConnectNotice'
import { AccountButton } from '@/components/Avatar'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { EmptyState } from '@/components/EmptyState'
import { Fab, useFabScroll } from '@/components/Fab'
import { Icon } from '@/components/Icon'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Segmented } from '@/components/Segmented'
import { Sheet } from '@/components/Sheet'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { BAR, LargeTitle, TopAppBar } from '@/components/TopAppBar'
import { useConnected } from '@/courses/api'
import { haptic } from '@/design/haptics'
import {
  answerContactRequest,
  markConversationRead,
  refreshLists,
  setConversationFlag,
  useArrivals,
  useContactRequests,
  useConversations,
  type ContactRequest,
  type Conversation,
  type ConversationFilter,
} from '@/messages/api'
import { ChatAvatar } from '@/messages/ChatAvatar'
import { ConfirmDialog } from '@/messages/Confirm'
import { ConversationRows } from '@/messages/ConversationRows'
import { otherOf, useConversationName } from '@/messages/model'
import { MessageSearch } from '@/messages/SearchView'
import { Bell } from '@/notifications/Bell'
import { useTabReselect } from '@/tabs/reselect'
import { color, radius, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'

/**
 * Messages (`mobile-d/05` §5.3, the web's list at phone size): search, All / Unread / Starred, then
 * contact requests, starred ones (notes to self first), teaching staff, groups and the others. A row
 * opens its conversation; a long press stars, mutes, marks read or deletes it. New writes to
 * someone from the student's courses.
 */
export default function MessagesScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { scrollY, onScroll, extended } = useFabScroll()
  const now = useNow().getTime()
  const { status, connected } = useConnected()
  const connect = useConnectNotice(t('msg.connectAbout'))
  const nameOf = useConversationName()
  const [filter, setFilter] = useState<ConversationFilter>('all')
  const pages = useConversations(filter, { enabled: connected })
  const requests = useContactRequests({ enabled: connected })
  const [titleBottom, setTitleBottom] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [searching, setSearching] = useState<'search' | 'new' | null>(null)
  const [options, setOptions] = useState<Conversation | null>(null)
  const [deleting, setDeleting] = useState<Conversation | null>(null)
  const [asking, setAsking] = useState(false)
  const scroll = useRef<Animated.ScrollView>(null)
  useTabReselect('messages', () => scroll.current?.scrollTo({ y: 0, animated: true }))

  useArrivals({ enabled: connected }, refreshLists)

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      status.refetch(),
      connected ? pages.refetch() : null,
      connected ? requests.refetch() : null,
    ]).catch(() => undefined)
    setRefreshing(false)
  }
  const open = (c: Conversation) =>
    router.push({ pathname: '/conversation/[id]', params: { id: c.id, name: nameOf(c) } })

  const all = (pages.data?.pages ?? []).flatMap((page) => page.conversations)
  const counts = pages.data?.pages[0]?.unread
  const unreadCount = counts ? counts.private + counts.group + counts.self : 0
  const isStaff = (c: Conversation) => (otherOf(c)?.staffIn.length ?? 0) > 0
  const rest = all.filter((c) => !c.starred)
  const sections =
    filter === 'all'
      ? [
          {
            title: t('msg.section.starred'),
            items: all
              .filter((c) => c.starred)
              .sort((a, b) => Number(b.kind === 'self') - Number(a.kind === 'self')),
          },
          { title: t('msg.section.staff'), items: rest.filter(isStaff) },
          { title: t('msg.section.groups'), items: rest.filter((c) => c.kind === 'group') },
          {
            title: t('msg.section.others'),
            items: rest.filter((c) => c.kind !== 'group' && !isStaff(c)),
          },
        ].filter((section) => section.items.length > 0)
      : [{ title: '', items: all }]

  let body: ReactNode
  if (connect.notice) body = connect.notice
  else if (!pages.data)
    body =
      pages.isError || status.isError ? (
        <Banner
          tone="error"
          title={t('activity.loadFailed')}
          action={
            <Button label={t('activity.retry')} variant="text" onPress={() => void refresh()} />
          }
        >
          {t('activity.loadFailedAbout')}
        </Banner>
      ) : (
        <View style={styles.skeletons} accessible accessibilityLabel={t('msg.loading')}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} style={styles.skRow} />
          ))}
        </View>
      )
  else
    body = (
      <>
        {pages.isError ? (
          <Banner
            tone="warning"
            action={
              <Button
                label={t('activity.retry')}
                variant="text"
                onPress={() => void pages.refetch()}
              />
            }
          >
            {t('activity.refreshFailed')}
          </Banner>
        ) : null}
        {filter === 'all' && requests.data && requests.data.length > 0 ? (
          <Requests requests={requests.data} />
        ) : null}
        {all.length === 0 ? (
          filter === 'all' ? (
            <EmptyState icon="chat" title={t('msg.empty.title')}>
              {t('msg.empty.body')}
            </EmptyState>
          ) : (
            <Text style={[type.bodyL, styles.muted, styles.none]}>
              {t(filter === 'unread' ? 'msg.noneUnread' : 'msg.noneStarred')}
            </Text>
          )
        ) : (
          sections.map((section) => (
            <View key={section.title}>
              {section.title ? <SectionTitle>{section.title}</SectionTitle> : null}
              <ConversationRows
                items={section.items}
                now={now}
                onOpen={open}
                onOptions={(c) => {
                  haptic('longPress')
                  setOptions(c)
                }}
              />
            </View>
          ))
        )}
        {pages.hasNextPage ? (
          <Button
            label={t('msg.showMore')}
            variant="text"
            loading={pages.isFetchingNextPage}
            onPress={() => void pages.fetchNextPage()}
          />
        ) : null}
      </>
    )

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        ref={scroll}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + BAR }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            progressViewOffset={insets.top + BAR}
            colors={[color.onPrimaryContainer]}
            progressBackgroundColor={color.primaryContainer}
          />
        }
      >
        <LargeTitle title={t('msg.title')} onBottom={setTitleBottom} />
        <View style={styles.list}>
          {connected ? (
            <>
              <Pressable
                accessibilityRole="search"
                accessibilityLabel={t('msg.search')}
                onPress={() => setSearching('search')}
                style={({ pressed }) => [styles.searchBar, pressed && styles.pressed]}
              >
                <Icon name="search" color={color.onSurfaceVariant} />
                <Text style={[type.bodyL, styles.muted, styles.flex]} numberOfLines={1}>
                  {t('msg.search')}
                </Text>
              </Pressable>
              <Segmented
                label={t('msg.filter.label')}
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: t('msg.filter.all') },
                  {
                    value: 'unread',
                    label: unreadCount
                      ? t('msg.filter.unreadCount', { count: unreadCount })
                      : t('msg.filter.unread'),
                  },
                  { value: 'starred', label: t('msg.filter.starred') },
                ]}
              />
            </>
          ) : null}
          {body}
        </View>
      </Animated.ScrollView>
      <TopAppBar
        large
        title={t('msg.title')}
        scrollY={scrollY}
        titleBottom={titleBottom}
        actions={
          <>
            {connected ? (
              <IconButton
                icon="search"
                label={t('msg.search')}
                onPress={() => setSearching('search')}
              />
            ) : null}
            <Bell />
            <AccountButton />
          </>
        }
      />
      {connected ? (
        <View style={styles.fab} pointerEvents="box-none">
          <Fab
            icon="editSquare"
            label={t('msg.new')}
            extended={extended}
            onPress={() => setSearching('new')}
          />
        </View>
      ) : null}
      <MessageSearch
        mode={searching}
        conversations={all}
        now={now}
        onClose={() => setSearching(null)}
        onConversation={open}
        onPerson={(person) =>
          router.push({
            pathname: '/conversation/[id]',
            params: { id: `dm-${person.id}`, name: person.fullName },
          })
        }
      />
      <Options
        conversation={options}
        onClose={() => setOptions(null)}
        onDelete={(c) => {
          setDeleting(c)
          setAsking(true)
        }}
      />
      <ConfirmDialog
        what={asking ? 'delete' : null}
        conversation={deleting}
        other={deleting ? otherOf(deleting) : null}
        name={deleting ? nameOf(deleting) : ''}
        onClose={() => setAsking(false)}
        onDone={() => undefined}
      />
      {connect.sheet}
    </View>
  )
}

/** What a long press on a row offers. */
function Options({
  conversation,
  onClose,
  onDelete,
}: {
  conversation: Conversation | null
  onClose: () => void
  onDelete: (conversation: Conversation) => void
}) {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const nameOf = useConversationName()
  // The last one stays while the sheet slides away.
  const [shown, setShown] = useState(conversation)
  if (conversation && conversation !== shown) setShown(conversation)
  const choose = (act: () => void) => () => {
    onClose()
    act()
  }
  const flag = (c: Conversation, which: 'star' | 'mute', on: boolean) => {
    const failed = () => snackbar(t('msg.failed'))
    void setConversationFlag(c, which, on).then((after) => {
      const words =
        which === 'star' ? (on ? 'msg.starred' : 'msg.unstarred') : on ? 'msg.muted' : 'msg.unmuted'
      snackbar(t(words), {
        label: t('msg.undo'),
        onPress: () => void setConversationFlag(after, which, !on).catch(failed),
      })
    }, failed)
  }
  return (
    <Sheet open={conversation !== null} onClose={onClose} closeLabel={t('common.close')}>
      {shown ? (
        <View style={styles.options}>
          <Text style={[type.titleL, styles.ink, styles.optionsTitle]} accessibilityRole="header">
            {nameOf(shown)}
          </Text>
          <List>
            <ListItem
              icon={shown.starred ? 'starFill' : 'star'}
              headline={shown.starred ? t('msg.unstar') : t('msg.star')}
              onPress={choose(() => flag(shown, 'star', !shown.starred))}
            />
            <ListItem
              icon={shown.muted ? 'notifications' : 'notificationsOff'}
              headline={shown.muted ? t('msg.unmute') : t('msg.mute')}
              onPress={choose(() => flag(shown, 'mute', !shown.muted))}
            />
            {shown.unread > 0 ? (
              <ListItem
                icon="doneAll"
                headline={t('msg.markRead')}
                onPress={choose(
                  () => void markConversationRead(shown).catch(() => snackbar(t('msg.failed'))),
                )}
              />
            ) : null}
            <ListItem
              icon="delete"
              danger
              headline={t('msg.delete')}
              onPress={choose(() => onDelete(shown))}
            />
          </List>
        </View>
      ) : null}
    </Sheet>
  )
}

/** Contact requests: Accept is named (no question), Decline asks (they aren't told). */
function Requests({ requests }: { requests: ContactRequest[] }) {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const [busy, setBusy] = useState<string | null>(null)
  const [declining, setDeclining] = useState<ContactRequest['from'] | null>(null)
  const [asking, setAsking] = useState(false)
  const answer = async (from: ContactRequest['from'], accept: boolean) => {
    setBusy(from.id)
    try {
      await answerContactRequest(from.id, accept)
      snackbar(
        accept ? t('msg.request.accepted', { name: from.fullName }) : t('msg.request.declined'),
      )
      if (accept) haptic('success')
    } catch {
      snackbar(t('msg.failed'))
    } finally {
      setBusy(null)
      setAsking(false)
    }
  }
  return (
    <View>
      <SectionTitle>{t('msg.section.requests')}</SectionTitle>
      <View style={styles.requests}>
        {requests.map(({ from }) => (
          <View key={from.id} style={styles.request}>
            <View style={styles.wants}>
              <ChatAvatar name={from.fullName} />
              <Text style={[type.bodyL, styles.ink, styles.flex]}>
                {t('msg.request.wants', { name: from.fullName })}
              </Text>
            </View>
            <View style={styles.answers}>
              <Button
                label={t('msg.request.decline')}
                variant="text"
                size="sm"
                disabled={busy === from.id}
                onPress={() => {
                  setDeclining(from)
                  setAsking(true)
                }}
              />
              <Button
                label={t('msg.request.accept')}
                accessibilityHint={t('msg.request.acceptNamed', { name: from.fullName })}
                size="sm"
                loading={busy === from.id && !asking}
                onPress={() => void answer(from, true)}
              />
            </View>
          </View>
        ))}
      </View>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        busy={busy !== null}
        icon="block"
        title={t('msg.request.declineTitle', { name: declining?.fullName ?? '' })}
        actions={
          <>
            <Button label={t('msg.cancel')} variant="text" onPress={() => setAsking(false)} />
            <Button
              label={t('msg.request.decline')}
              variant="textDanger"
              loading={busy !== null}
              onPress={() => {
                if (declining) void answer(declining, false)
              }}
            />
          </>
        }
      >
        {t('msg.request.declineBody')}
      </Dialog>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingBottom: 96 },
  list: { paddingHorizontal: space.lg, gap: space.md },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  none: { textAlign: 'center', paddingVertical: space.xl },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    minHeight: 56,
    paddingHorizontal: space.lg,
    borderRadius: radius.full,
    backgroundColor: color.surfaceContainerHigh,
  },
  pressed: { opacity: 0.8 },
  fab: { position: 'absolute', right: space.lg, bottom: space.lg },
  options: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  optionsTitle: { paddingHorizontal: space.sm },
  requests: { gap: 2 },
  request: {
    padding: space.lg,
    gap: space.sm,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  wants: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  answers: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
  skeletons: { gap: 2 },
  skRow: { height: 72, borderRadius: radius.sm },
})
