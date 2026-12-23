import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { List, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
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
  const { items, own, cv, now } = useDueItems()
  const next = dueSoon(items, now)

  let content
  if ((own.isPending && !own.data) || (next.length === 0 && cv.pending && uptLinked)) {
    content = <Skeleton style={styles.skeleton} />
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
        {t('today.dueSoon')}
      </SectionTitle>
      <View style={styles.body}>
        <CampusVirtualLine campusVirtual={cv} uptLinked={uptLinked} />
        {content}
      </View>
    </View>
  )
}

/**
 * Campus Virtual's state when it adds nothing to the list: not connected (Profile connects it;
 * left out while UPT isn't linked, where the UPT banner says it), expired, or failing.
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

  if (line === 'expired' || (line === 'connect' && uptLinked)) {
    return (
      <Banner
        tone={line === 'expired' ? 'warning' : 'info'}
        icon={line === 'expired' ? 'cloudOff' : 'link'}
        action={
          <Button
            label={t('deadlines.goToProfile')}
            variant="text"
            onPress={() => router.navigate('/profile')}
          />
        }
      >
        {line === 'expired' ? t('deadlines.expired') : t('deadlines.connect')}
      </Banner>
    )
  }
  if (line === 'failed' || line === 'refreshFailed') {
    return (
      <Banner
        tone={line === 'failed' ? 'error' : 'warning'}
        action={
          <Button
            label={t('deadlines.retry')}
            variant="text"
            onPress={() => void campusVirtual.refetch()}
          />
        }
      >
        {line === 'refreshFailed' ? t('deadlines.refreshFailed') : t('deadlines.failed')}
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
