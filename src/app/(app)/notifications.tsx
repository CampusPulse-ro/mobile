import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useCourseLook } from '@/activity/course'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { Icon, type IconName } from '@/components/Icon'
import { List, ListItem, SectionTitle } from '@/components/List'
import { SavedNotice } from '@/components/SavedNotice'
import { openLink } from '@/components/openLink'
import { SubjectAvatar } from '@/components/Shape'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useConnected, useCourseList, type CourseSummary } from '@/courses/api'
import { useAgo } from '@/forums/ago'
import { Rows } from '@/forums/ForumView'
import {
  markNotificationsRead,
  useInbox,
  type NotificationItem,
  type NotificationKind,
} from '@/notifications/api'
import { destinationOf, stepNow } from '@/notifications/targets'
import { TurnOnCard } from '@/notifications/TurnOnCard'
import { daysFrom } from '@/shared/timetable/dates'
import { color, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'
import { campusToday } from '@/timetable/dates'

const ICON: Record<NotificationKind, IconName> = {
  message: 'chat',
  grade: 'grade',
  announcement: 'campaign',
  campusVirtual: 'notifications',
  quizOpens: 'quiz',
  signupOpens: 'ballot',
}
const BUCKETS = ['today', 'week', 'earlier'] as const

/** A row: an item, or the latest of a conversation's messages with how many there are. */
interface Entry {
  item: NotificationItem
  count: number
  /** The unread ones among them. */
  unread: string[]
}

/** One row per item, but one per conversation: ten messages from someone are one thing to open. */
function entriesOf(items: NotificationItem[]): Entry[] {
  const entries: Entry[] = []
  const chats = new Map<string, Entry>()
  for (const item of items) {
    const chat = item.kind === 'message' && item.target ? chats.get(item.target) : undefined
    const entry = chat ?? { item, count: 0, unread: [] }
    entry.count++
    if (!item.read) entry.unread.push(item.id)
    if (chat) continue
    entries.push(entry)
    if (item.kind === 'message' && item.target) chats.set(item.target, entry)
  }
  return entries
}

/**
 * CampusPulse's inbox (`/notifications`, `mobile-d/05` §5.4): what the API found on Campus Virtual
 * (messages, grades, announcements, its own notifications, openings the student asked about), newest
 * first, in today, this week and earlier. A row opens what it is about and is read; Mark all as
 * read; the settings are in Profile.
 */
export default function NotificationsScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const snackbar = useSnackbar()
  const bar = useAppBarScroll()
  const now = useNow().getTime()
  const inbox = useInbox()
  const { connected } = useConnected()
  const list = useCourseList({ enabled: connected })
  const courses = new Map((list.data?.groups ?? []).flatMap((g) => g.courses).map((c) => [c.id, c]))
  const [refreshing, setRefreshing] = useState(false)
  const [marking, setMarking] = useState(false)
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))

  const items = (inbox.data?.pages ?? []).flatMap((page) => page.items)
  const bucketOf = (item: NotificationItem) => {
    const days = daysFrom(
      campusToday(new Date(Date.parse(item.createdAt))),
      campusToday(new Date(now)),
    )
    return days <= 0 ? 'today' : days < 7 ? 'week' : 'earlier'
  }
  const open = ({ item, unread }: Entry) => {
    void markNotificationsRead({ ids: unread }).catch(() => undefined)
    const destination = destinationOf(item.target)
    if (destination === null) return
    if ('web' in destination) openLink(destination.web)
    else if ('step' in destination) void stepNow(destination.step).then((href) => router.push(href))
    else router.push(destination.href)
  }
  const markAll = async () => {
    setMarking(true)
    try {
      await markNotificationsRead('all')
      snackbar(t('notif.markedRead'))
    } catch {
      snackbar(t('notif.markFailed'))
    }
    setMarking(false)
  }
  const refresh = async () => {
    setRefreshing(true)
    await inbox.refetch().catch(() => undefined)
    setRefreshing(false)
  }

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xxl },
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
        <TurnOnCard why={t('notif.why')} />
        {!inbox.data ? (
          inbox.isError ? (
            <Banner
              tone="error"
              title={t('notif.failed')}
              action={
                <Button
                  label={t('notif.tryAgain')}
                  variant="text"
                  onPress={() => void inbox.refetch()}
                />
              }
            >
              {t('activity.loadFailedAbout')}
            </Banner>
          ) : (
            <Rows own label={t('notif.loading')} count={5} />
          )
        ) : items.length === 0 ? (
          <EmptyState icon="notifications" title={t('notif.empty.title')}>
            {t('notif.empty.body')}
          </EmptyState>
        ) : (
          <>
            <SavedNotice own query={inbox} />
            {BUCKETS.map((bucket) => {
              const group = entriesOf(items.filter((item) => bucketOf(item) === bucket))
              return group.length === 0 ? null : (
                <View key={bucket}>
                  <SectionTitle>{t(`news.${bucket}`)}</SectionTitle>
                  <List>
                    {group.map((entry) => (
                      <Row
                        key={entry.item.id}
                        entry={entry}
                        course={courses.get(entry.item.courseId ?? 0)}
                        now={now}
                        onOpen={() => open(entry)}
                      />
                    ))}
                  </List>
                </View>
              )
            })}
            {inbox.hasNextPage ? (
              <Button
                label={t('notif.showMore')}
                variant="text"
                loading={inbox.isFetchingNextPage}
                onPress={() => void inbox.fetchNextPage()}
              />
            ) : null}
          </>
        )}
      </Animated.ScrollView>
      <TopAppBar
        title={t('notif.title')}
        scrollY={bar.scrollY}
        onBack={back}
        backLabel={t('nav.back')}
        actions={
          <>
            {items.some((item) => !item.read) ? (
              <IconButton
                icon="doneAll"
                label={t('notif.markAll')}
                disabled={marking}
                onPress={() => void markAll()}
              />
            ) : null}
            <IconButton
              icon="settings"
              label={t('notif.settingsLink')}
              onPress={() => router.push({ pathname: '/profile', params: { at: 'notifications' } })}
            />
          </>
        }
      />
    </View>
  )
}

function Row({
  entry: { item, count, unread },
  course,
  now,
  onOpen,
}: {
  entry: Entry
  course: CourseSummary | undefined
  now: number
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const ago = useAgo()
  const look = useCourseLook(course ?? null)
  const when = ago(item.createdAt, now)
  // The API never keeps a message's text: say what it is.
  const body =
    item.kind === 'message'
      ? [t('notif.messages', { count }), item.body].filter(Boolean).join(' · ')
      : item.body
  const read = unread.length === 0
  return (
    <ListItem
      three={body !== ''}
      leading={
        look && item.kind !== 'message' ? (
          <SubjectAvatar short={look.short} tone={look.tone} shape={look.shape} size={40} />
        ) : (
          <View style={styles.mark}>
            <Icon name={ICON[item.kind]} size={20} color={color.onSecondaryContainer} />
          </View>
        )
      }
      headline={
        <View style={styles.title}>
          {read ? null : <View style={styles.dot} />}
          <Text
            style={[type.bodyL, styles.ink, styles.flex, !read && styles.strong]}
            numberOfLines={2}
          >
            {item.title}
          </Text>
        </View>
      }
      supporting={
        body ? (
          <Text style={[type.bodyM, styles.muted]} numberOfLines={2}>
            {body}
          </Text>
        ) : undefined
      }
      trailing={<Text style={[type.bodyS, styles.muted, styles.when]}>{when}</Text>}
      accessibilityLabel={[item.title, body, read ? null : t('notif.unread'), when]
        .filter(Boolean)
        .join(', ')}
      onPress={onOpen}
    />
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg, gap: space.sm },
  mark: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.secondaryContainer,
  },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.primary },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  strong: { fontFamily: 'RobotoFlex-SemiBold' },
  muted: { color: color.onSurfaceVariant },
  when: { maxWidth: 88, textAlign: 'right' },
})
