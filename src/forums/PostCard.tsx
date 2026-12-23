import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'

import { FileRow } from '@/activity/FileRow'
import { Button } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { Icon } from '@/components/Icon'
import { List } from '@/components/List'
import { MenuButton, type MenuItem } from '@/components/Menu'
import { PersonMark } from '@/components/PersonMark'
import { Text } from '@/components/Text'
import { HtmlContent } from '@/html/HtmlContent'
import { useDueLabel } from '@/i18n/due'
import { color, radius, space, type } from '@/theme'

import type { Post } from './api'

/**
 * One forum post (the web's `PostCard`): who (a Teacher label for the teaching staff) and when, the
 * text, its attachments, Reply; Edit and Delete for the student's own while Campus Virtual allows
 * it. A new or just posted one starts in the primary tint and settles.
 */
export function PostCard({
  post,
  isNew,
  photo,
  replyingTo,
  courseId,
  cvUrl,
  now,
  highlighted,
  selected,
  onReply,
  onEdit,
  onDelete,
}: {
  post: Post
  /** Written since the student last read it. */
  isNew: boolean
  photo: string | undefined
  /** Whom it answers, when that isn't the discussion's first post. */
  replyingTo: string | null
  courseId: number
  cvUrl: string
  now: number
  highlighted: boolean
  /** The composer writes about it now. */
  selected: boolean
  onReply: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const label = useDueLabel()
  const tint = useSharedValue(isNew ? 1 : 0)
  useEffect(() => {
    if (highlighted || isNew) tint.set(1)
    tint.set(withDelay(600, withTiming(0, { duration: 900 })))
  }, [highlighted, isNew, tint])
  const settle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      tint.get(),
      [0, 1],
      [color.surfaceContainer, color.primaryContainer],
    ),
  }))
  const items: MenuItem[] = []
  if (post.canEdit) items.push({ icon: 'edit', label: t('forum.edit'), onPress: onEdit })
  if (post.canDelete) items.push({ icon: 'delete', label: t('forum.delete'), onPress: onDelete })
  const name = post.own ? t('forum.you') : post.authorName
  const when = post.createdAt ? label(Date.parse(post.createdAt), now) : ''
  return (
    <Animated.View style={[styles.card, selected && styles.selected, settle]}>
      <View style={styles.head}>
        <View
          style={styles.who}
          accessible
          accessibilityRole="header"
          accessibilityLabel={[
            name,
            post.authorIsStaff ? t('forum.teacher') : null,
            when,
            isNew ? t('course.new') : null,
            replyingTo ? t('forum.inReplyTo', { name: replyingTo }) : null,
          ]
            .filter(Boolean)
            .join(', ')}
        >
          <PersonMark name={post.authorName} url={photo} fileId={post.authorPhoto?.fileId} />
          <View style={styles.flex}>
            <View style={styles.name}>
              <Text style={[type.titleS, styles.ink, styles.shrink]} numberOfLines={1}>
                {name}
              </Text>
              {post.authorIsStaff ? <Chip kind="small" label={t('forum.teacher')} /> : null}
            </View>
            <Text style={[type.bodyS, styles.muted]}>{when}</Text>
          </View>
        </View>
        {items.length > 0 ? <MenuButton label={t('forum.postMenu')} items={items} /> : null}
      </View>
      {replyingTo ? (
        <View style={styles.answers} importantForAccessibility="no-hide-descendants">
          <Icon name="reply" size={16} color={color.onSurfaceVariant} />
          <Text style={[type.labelM, styles.muted]} numberOfLines={1}>
            {t('forum.inReplyTo', { name: replyingTo })}
          </Text>
        </View>
      ) : null}
      {post.deleted ? (
        <Text style={[type.bodyM, styles.muted, styles.italic]}>{t('forum.postDeleted')}</Text>
      ) : (
        <HtmlContent html={post.html} lines={null} courseId={courseId} />
      )}
      {post.attachments.length > 0 ? (
        <List>
          {post.attachments.map((file) => (
            <FileRow
              key={file.fileId}
              name={file.name}
              bytes={file.size}
              fileId={file.fileId}
              mimeType={file.mimeType}
              modifiedAt={file.modifiedAt}
              cvUrl={cvUrl}
              courseId={courseId}
            />
          ))}
        </List>
      ) : null}
      {post.canReply && !post.deleted ? (
        <View style={styles.actions}>
          <Button
            label={t('forum.reply')}
            icon="reply"
            variant="text"
            size="sm"
            onPress={onReply}
            accessibilityHint={t('forum.replyingTo', { name: post.authorName })}
          />
        </View>
      ) : null}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lgInc,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  selected: { borderColor: color.primary },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  name: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  shrink: { flexShrink: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  italic: { fontStyle: 'italic' },
  answers: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  actions: { alignItems: 'flex-end', marginRight: -space.sm, marginBottom: -space.xs },
})
