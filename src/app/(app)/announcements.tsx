import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { shortCodeOf } from '@/activity/course'
import { LoadFailed } from '@/components/LoadFailed'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { EmptyState } from '@/components/EmptyState'
import { List, SectionTitle } from '@/components/List'
import { SavedNotice } from '@/components/SavedNotice'
import { useSnackbar } from '@/components/Snackbar'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useConnected, useCourseList } from '@/courses/api'
import { AnnouncementRow } from '@/forums/AnnouncementRow'
import {
  markAnnouncementsRead,
  refreshAnnouncements,
  useAnnouncements,
  type Announcement,
} from '@/forums/api'
import { Rows } from '@/forums/ForumView'
import { hasOlder } from '@/forums/older'
import { daysFrom } from '@/shared/timetable/dates'
import { color, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'
import { campusToday } from '@/timetable/dates'

type Bucket = 'today' | 'week' | 'earlier'
const BUCKETS: Bucket[] = ['today', 'week', 'earlier']

function bucketOf(item: Announcement, now: number): Bucket {
  if (!item.postedAt) return 'earlier'
  const days = daysFrom(
    campusToday(new Date(Date.parse(item.postedAt))),
    campusToday(new Date(now)),
  )
  return days <= 0 ? 'today' : days < 7 ? 'week' : 'earlier'
}

/**
 * The announcements of every course in one place (`/announcements`, the web's `NewsView`), newest
 * first, or one course's (`?course=<id>`): chips by course (those with posts), today, this week,
 * earlier, and Mark all as read while something is new. A post opens its discussion.
 */
export default function AnnouncementsScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const snackbar = useSnackbar()
  const bar = useAppBarScroll()
  const now = useNow().getTime()
  const params = useLocalSearchParams<{ course?: string }>()
  const only = Number(params.course) > 0 ? Number(params.course) : null
  const [picked, setPicked] = useState<number | null>(null)
  const course = only ?? picked
  const { connected, ended, status } = useConnected()
  const feed = useAnnouncements(course, { enabled: connected })
  // The chips come from the whole feed, whichever course is shown.
  const all = useAnnouncements(null, { enabled: connected && only === null })
  const list = useCourseList({ enabled: connected })
  const names = new Map((list.data?.groups ?? []).flatMap((g) => g.courses).map((c) => [c.id, c]))
  const [refreshing, setRefreshing] = useState(false)
  const [marking, setMarking] = useState(false)
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))

  const items = feed.data?.items ?? []
  // The API's own copy can be older than its answer. A copy an older version stored has no time.
  const readAt = Date.parse(feed.data?.asOf ?? '') || undefined
  const chips = only === null ? (all.data?.courses ?? []) : []
  const anyNew = items.some((item) => item.isNew)
  const onlyCourse = only === null ? null : names.get(only)

  const refresh = async () => {
    setRefreshing(true)
    await refreshAnnouncements().catch(() => undefined)
    setRefreshing(false)
  }
  const markAll = async () => {
    setMarking(true)
    try {
      await markAnnouncementsRead(course)
      snackbar(t('news.markedRead'))
    } catch {
      snackbar(t('news.markFailed'))
    }
    setMarking(false)
  }

  let body
  if (!connected && !ended && !status.isPending)
    body = (
      <Banner tone="info" icon="linkOff" title={t('activity.notConnected')}>
        {t('courses.connectAbout')}
      </Banner>
    )
  else if (!feed.data && feed.isError) body = <LoadFailed onRetry={() => void feed.refetch()} />
  else if (!feed.data) body = <Rows label={t('news.loading')} count={5} />
  else if (items.length === 0) body = <EmptyState icon="campaign" title={t('news.empty')} />
  else
    body = (
      <>
        <SavedNotice query={feed} readAt={readAt} />
        {BUCKETS.map((bucket) => {
          const group = items.filter((item) => bucketOf(item, now) === bucket)
          return group.length === 0 ? null : (
            <View key={bucket}>
              <SectionTitle>{t(`news.${bucket}`)}</SectionTitle>
              <List>
                {group.map((item) => (
                  <AnnouncementRow
                    key={item.discussionId}
                    item={item}
                    shortName={names.get(item.courseId)?.shortName ?? ''}
                    now={now}
                  />
                ))}
              </List>
            </View>
          )
        })}
        {!hasOlder(feed.data) ? null : course === null ? (
          <Text style={[type.bodyM, styles.older]}>{t('news.older')}</Text>
        ) : (
          <Button
            variant="text"
            icon="history"
            label={t('news.showOlder')}
            onPress={() =>
              router.push({
                pathname: '/activity/[cmid]',
                params: { cmid: String(items[0].forumCmid) },
              })
            }
            style={styles.olderButton}
          />
        )}
      </>
    )

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingTop: insets.top + BAR,
          paddingBottom: insets.bottom + space.xxl,
        }}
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
        {chips.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            accessibilityLabel={t('news.filter')}
          >
            <Chip
              kind="filter"
              label={t('news.all')}
              selected={course === null}
              onPress={() => setPicked(null)}
            />
            {chips.map((c) => (
              <Chip
                key={c.courseId}
                kind="filter"
                label={`${shortCodeOf(c)}${c.newCount > 0 ? ` ${c.newCount}` : ''}`}
                accessibilityLabel={[
                  c.fullName,
                  c.newCount > 0 ? t('news.newCount', { count: c.newCount }) : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                selected={course === c.courseId}
                onPress={() => setPicked(c.courseId)}
              />
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.content}>{body}</View>
      </Animated.ScrollView>
      <TopAppBar
        title={
          onlyCourse ? t('news.titleOf', { course: shortCodeOf(onlyCourse) }) : t('news.title')
        }
        scrollY={bar.scrollY}
        onBack={back}
        backLabel={t('nav.back')}
        actions={
          anyNew ? (
            <IconButton
              icon="doneAll"
              label={t('news.markAllRead')}
              onPress={() => void markAll()}
              disabled={marking}
            />
          ) : undefined
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  older: { color: color.onSurfaceVariant, marginTop: space.lg },
  olderButton: { alignSelf: 'flex-start', marginTop: space.md },
})
