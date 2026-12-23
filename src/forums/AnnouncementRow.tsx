import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useCourseLook } from '@/activity/course'
import { Icon } from '@/components/Icon'
import { ListItem } from '@/components/List'
import { SubjectAvatar } from '@/components/Shape'
import { Text } from '@/components/Text'
import { color, type } from '@/theme'

import { useAgo } from './ago'
import type { Announcement } from './api'

/** An announcement in a list: its course's shape, the subject (a dot while new), who and how it starts. */
export function AnnouncementRow({
  item,
  shortName,
  now,
}: {
  item: Announcement
  /** Its course's short name, for the code and the shape it has everywhere else. */
  shortName: string
  now: number
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const ago = useAgo()
  const look = useCourseLook({ shortName, fullName: item.courseName })
  const when = ago(item.postedAt, now)
  return (
    <ListItem
      three
      leading={
        look ? (
          <SubjectAvatar short={look.short} tone={look.tone} shape={look.shape} size={40} />
        ) : null
      }
      headline={
        <View style={styles.name}>
          {item.isNew ? <View style={styles.dot} /> : null}
          {item.pinned ? <Icon name="pushPin" size={16} color={color.primary} /> : null}
          <Text
            style={[type.bodyL, styles.ink, styles.flex, item.isNew && styles.strong]}
            numberOfLines={2}
          >
            {item.subject}
          </Text>
        </View>
      }
      supporting={
        <Text style={[type.bodyM, styles.muted]} numberOfLines={2}>
          {t('news.excerpt', { author: item.authorName, text: item.excerpt })}
        </Text>
      }
      trailing={
        <>
          <Text style={[type.bodyS, styles.muted, styles.when]}>{when}</Text>
          {item.hasAttachments ? (
            <Icon name="attachFile" size={16} color={color.onSurfaceVariant} />
          ) : null}
        </>
      }
      accessibilityLabel={[
        item.isNew ? t('course.new') : null,
        item.subject,
        look?.name ?? item.courseName,
        t('news.excerpt', { author: item.authorName, text: item.excerpt }),
        when,
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={() =>
        router.push({
          pathname: '/discussion/[id]',
          params: { id: String(item.discussionId), name: item.subject },
        })
      }
    />
  )
}

const styles = StyleSheet.create({
  name: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.primary },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  strong: { fontFamily: 'RobotoFlex-SemiBold' },
  muted: { color: color.onSurfaceVariant },
  when: { maxWidth: 88, textAlign: 'right' },
})
