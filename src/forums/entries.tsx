import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/Button'
import { List, ListItem, SectionTitle } from '@/components/List'
import { useConnected, useCourseList } from '@/courses/api'
import { space } from '@/theme'
import { useNow } from '@/timetable/classes'

import { useAgo } from './ago'
import { AnnouncementRow } from './AnnouncementRow'
import { useAnnouncements } from './api'

/** Courses' way to every course's announcements, with how many are new; nothing without any. */
export function AnnouncementsLink() {
  const { t } = useTranslation()
  const router = useRouter()
  const { connected } = useConnected()
  const feed = useAnnouncements(null, { enabled: connected })
  if (!feed.data || feed.data.items.length === 0) return null
  const fresh = feed.data.courses.reduce((sum, course) => sum + course.newCount, 0)
  return (
    <List>
      <ListItem
        icon="campaign"
        headline={t('news.title')}
        supporting={fresh > 0 ? t('news.newCount', { count: fresh }) : feed.data.items[0].subject}
        chevron
        onPress={() => router.push('/announcements')}
      />
    </List>
  )
}

/** A course's announcements (`courses-ux/02` §2.6): how many are new and the newest one's subject. */
export function CourseAnnouncements({ courseId }: { courseId: number }) {
  const { t } = useTranslation()
  const router = useRouter()
  const ago = useAgo()
  const now = useNow().getTime()
  const { connected } = useConnected()
  const items = useAnnouncements(courseId, { enabled: connected }).data?.items ?? []
  if (items.length === 0) return null
  const fresh = items.filter((item) => item.isNew)
  const newest = fresh[0] ?? items[0]
  return (
    <List>
      <ListItem
        icon="campaign"
        headline={
          fresh.length > 0
            ? `${t('news.title')}, ${t('news.newCount', { count: fresh.length })}`
            : t('news.title')
        }
        supporting={t('news.rowLine', {
          subject: newest.subject,
          when: ago(newest.postedAt, now),
        })}
        chevron
        onPress={() =>
          router.push({ pathname: '/announcements', params: { course: String(courseId) } })
        }
      />
    </List>
  )
}

/** Today's newest announcement the student hasn't read; nothing at all without one. */
export function NewestAnnouncement() {
  const { t } = useTranslation()
  const router = useRouter()
  const now = useNow().getTime()
  const { connected } = useConnected()
  const feed = useAnnouncements(null, { enabled: connected })
  const unread = (feed.data?.items ?? []).filter((item) => item.isNew)
  const courses = useCourseList({ enabled: connected && unread.length > 0 })
  const newest = unread[0]
  // News of an access that has ended is old.
  if (!connected || !newest) return null
  const course = courses.data?.groups
    .flatMap((g) => g.courses)
    .find((c) => c.id === newest.courseId)
  return (
    <View style={styles.section}>
      <SectionTitle
        trailing={
          <Button
            label={
              unread.length > 1
                ? t('today.moreAnnouncements', { count: unread.length - 1 })
                : t('today.allAnnouncements')
            }
            variant="text"
            size="sm"
            onPress={() => router.push('/announcements')}
          />
        }
      >
        {t('today.newAnnouncement')}
      </SectionTitle>
      <List>
        <AnnouncementRow item={newest} shortName={course?.shortName ?? ''} now={now} />
      </List>
    </View>
  )
}

const styles = StyleSheet.create({ section: { marginBottom: space.sm } })
