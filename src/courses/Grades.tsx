import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { hasContent } from '@/activity/html'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { Waiting } from '@/components/Waiting'
import { HtmlContent } from '@/html/HtmlContent'
import { color, radius, space, type } from '@/theme'

import type { GradeItem, Grades } from './api'
import { kindIcon, useGradeFormat } from './model'

/**
 * A course's grades (the web's `GradesView`): its categories, each item with the grade as
 * numbers in the app's language (from the raw values), "Not graded yet" otherwise, the feedback
 * behind a tap, the course total with its caveat. An item with an activity opens it.
 */
export function GradesView({
  grades,
  pending,
  failed,
  onRetry,
}: {
  grades: Grades | undefined
  pending: boolean
  failed: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const format = useGradeFormat()

  if (!grades) {
    if (pending)
      return (
        <Waiting label={t('grades.loading')} style={styles.skeleton}>
          <Skeleton style={styles.skRow} />
          <Skeleton style={styles.skRow} />
          <Skeleton style={styles.skRow} />
        </Waiting>
      )
    if (failed)
      return (
        <Banner
          tone="error"
          title={t('activity.loadFailed')}
          action={<Button label={t('activity.retry')} variant="text" onPress={onRetry} />}
        >
          {t('activity.loadFailedAbout')}
        </Banner>
      )
    return null
  }
  if (!grades.available) {
    return <Text style={[type.bodyL, styles.muted, styles.note]}>{t('grades.notShown')}</Text>
  }
  const items = grades.categories.flatMap((c) => c.items)
  if (items.length === 0) {
    return <Text style={[type.bodyL, styles.muted, styles.note]}>{t('grades.noneYet')}</Text>
  }
  return (
    <View style={styles.view}>
      {grades.categories.map((category) =>
        category.items.length > 0 ? (
          <View key={category.id} style={styles.category}>
            {category.name ? <SectionTitle>{category.name}</SectionTitle> : null}
            <List>
              {category.items.map((item) => (
                <GradeRow key={item.id} item={item} />
              ))}
            </List>
          </View>
        ) : null,
      )}
      {grades.courseTotal ? (
        <View style={styles.total}>
          <View style={styles.totalRow}>
            <Text style={[type.titleM, styles.ink, styles.flex]}>{t('grades.total')}</Text>
            <Text style={[type.titleM, styles.ink, styles.tabular]}>
              {format.grade(grades.courseTotal) ?? t('grades.dash')}
            </Text>
          </View>
          <Text style={[type.bodyS, styles.muted]}>{t('grades.totalNote')}</Text>
        </View>
      ) : null}
    </View>
  )
}

function GradeRow({ item }: { item: GradeItem }) {
  const { t } = useTranslation()
  const router = useRouter()
  const format = useGradeFormat()
  const [open, setOpen] = useState(false)
  const value = format.grade(item.value)
  const feedback = hasContent(item.feedbackHtml)
  const supporting = [
    value ? format.percent(item.value) : t('grades.notYet'),
    feedback && !open ? t('grades.feedback') : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <View>
      <ListItem
        icon={item.module ? kindIcon(item.module) : 'grade'}
        headline={item.name}
        supporting={supporting}
        trailing={
          <Text style={[type.titleS, value ? styles.ink : styles.muted, styles.tabular]}>
            {value ?? t('grades.dash')}
          </Text>
        }
        onPress={
          feedback
            ? () => setOpen(!open)
            : item.cmid !== null
              ? () =>
                  router.push({
                    pathname: '/activity/[cmid]',
                    params: { cmid: String(item.cmid) },
                  })
              : undefined
        }
      />
      {open && feedback ? (
        <View style={styles.feedback}>
          <Text style={[type.labelL, styles.muted]}>{t('grades.feedback')}</Text>
          <HtmlContent html={item.feedbackHtml} textStyle={type.bodyM} lines={null} />
          {item.cmid !== null ? (
            <View style={styles.start}>
              <Button
                label={t('course.openActivity')}
                variant="text"
                size="sm"
                onPress={() =>
                  router.push({ pathname: '/activity/[cmid]', params: { cmid: String(item.cmid) } })
                }
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  view: { gap: space.lg },
  category: { gap: 0 },
  flex: { flex: 1 },
  start: { flexDirection: 'row' },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  tabular: { fontVariant: ['tabular-nums'] },
  note: { paddingHorizontal: 4, paddingVertical: space.lg },
  total: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainerHigh,
  },
  totalRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  feedback: {
    gap: space.xs,
    padding: space.lg,
    backgroundColor: color.surfaceContainerLow,
  },
  skeleton: { gap: 2 },
  skRow: { height: 64, borderRadius: radius.xs },
})
