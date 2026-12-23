import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AccessEnded } from '@/campusVirtual/AccessEnded'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { List, SectionTitle } from '@/components/List'
import { SavedNotice } from '@/components/SavedNotice'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { NotHere, Waiting } from '@/components/Waiting'
import { color, radius, space, type } from '@/theme'

import type { CampusVirtualDeadlines } from './api'
import { dueSoon } from './items'
import { CvDueRow, OwnDueRow } from './rows'
import { useDueItems } from './useDueItems'

/**
 * Today's "Due soon" (the web's `DueSoon`): three deadlines that aren't done, the student's own and
 * Campus Virtual's (the latest overdue one, then the next ones), and a way to all of them. A Campus
 * Virtual row opens its activity; an own row opens its sheet on Deadlines. Small and
 * non-blocking: a failure of either source is a line, never in the way of the rest of Today.
 */
export function DueSoon({ uptLinked }: { uptLinked: boolean | undefined }) {
  const { t } = useTranslation()
  const router = useRouter()
  const { items, own, cv, now, copy } = useDueItems()
  const next = dueSoon(items, now)

  let content
  if ((own.isPending && !own.data) || (next.length === 0 && cv.pending && uptLinked)) {
    content =
      cv.line === 'missing' && own.data ? null : (
        <Waiting own label={t('deadlines.loading')}>
          <Skeleton style={styles.skeleton} />
        </Waiting>
      )
  } else if (own.isError && !own.data && next.length === 0) {
    content = (
      <Banner
        tone="error"
        action={
          <Button label={t('deadlines.retry')} variant="text" onPress={() => void own.refetch()} />
        }
      >
        {t('deadlines.loadFailed')}
      </Banner>
    )
  } else if (next.length === 0 && cv.unread) {
    // Not "Nothing due": the line above says what is missing.
    content = null
  } else if (next.length === 0) {
    content = <Text style={[type.bodyM, styles.muted]}>{t('today.nothingDue')}</Text>
  } else {
    content = (
      <List>
        {next.map((item) =>
          item.source === 'cv' ? (
            <CvDueRow key={item.key} item={item} now={now} />
          ) : (
            <OwnDueRow
              key={item.key}
              item={item}
              now={now}
              onOpen={() =>
                router.navigate({
                  pathname: '/deadlines',
                  params: { edit: item.deadline.id },
                })
              }
            />
          ),
        )}
      </List>
    )
  }

  return (
    <View style={styles.section}>
      <SectionTitle
        trailing={
          <Button
            label={t('today.allDeadlines')}
            variant="text"
            size="sm"
            onPress={() => router.navigate('/deadlines')}
          />
        }
      >
        {next.length > 0 && next.every((item) => item.dueAt < now)
          ? t('today.late')
          : t('today.dueSoon')}
      </SectionTitle>
      <View style={styles.body}>
        <SavedNotice own query={copy} />
        {/* With nothing on the phone at all, one line says it for both. */}
        {cv.line === 'missing' && !own.data ? null : (
          <CampusVirtualLine campusVirtual={cv} uptLinked={uptLinked} />
        )}
        {content}
      </View>
    </View>
  )
}

/**
 * Campus Virtual's state when it adds nothing to the list: not connected (Profile connects it;
 * left out while UPT isn't linked, where the UPT banner says it), expired, failing, or never read on
 * this phone while it is offline: a list that is short without a word would look complete.
 */
export function CampusVirtualLine({
  campusVirtual,
  uptLinked,
}: {
  campusVirtual: CampusVirtualDeadlines
  uptLinked: boolean | undefined
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const { line } = campusVirtual

  if (line === 'expired')
    return <AccessEnded savedAt={campusVirtual.data ? (campusVirtual.savedAt ?? null) : null} />
  if (line === 'connect' && uptLinked) {
    return (
      <Banner
        tone="info"
        icon="link"
        action={
          <Button
            label={t('deadlines.goToProfile')}
            variant="text"
            onPress={() => router.navigate('/profile')}
          />
        }
      >
        {t('deadlines.connect')}
      </Banner>
    )
  }
  if (line === 'missing' && uptLinked !== false) return <NotHere>{t('deadlines.missing')}</NotHere>
  if (line === 'failed') {
    return (
      <Banner
        tone="error"
        action={
          <Button
            label={t('deadlines.retry')}
            variant="text"
            onPress={() => void campusVirtual.refetch()}
          />
        }
      >
        {t('deadlines.failed')}
      </Banner>
    )
  }
  return null
}

const styles = StyleSheet.create({
  section: { gap: 0 },
  body: { gap: space.sm },
  muted: { color: color.onSurfaceVariant, paddingHorizontal: 4 },
  skeleton: { height: 72, borderRadius: radius.lgInc },
})
