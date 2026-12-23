import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useOnline } from '@/api/online'
import { useAccessEnd } from '@/campusVirtual/access'
import { AccessEnded } from '@/campusVirtual/AccessEnded'
import { useSavedWhen } from '@/i18n/savedWhen'
import { color, radius, space, type } from '@/theme'

import { Button } from './Button'
import { Icon } from './Icon'
import { Text } from './Text'

/** The parts of a query result this needs (any `useQuery` result has them). */
export interface SavedQuery {
  data: unknown
  dataUpdatedAt: number
  isError: boolean
  isFetching: boolean
  refetch: () => Promise<unknown>
}

/** Several queries as one: as old as the oldest of them. */
export function oldestOf(...queries: SavedQuery[]): SavedQuery {
  const read = queries.filter((query) => query.data !== undefined)
  return {
    data: read[0]?.data,
    dataUpdatedAt: read.length > 0 ? Math.min(...read.map((query) => query.dataUpdatedAt)) : 0,
    isError: read.some((query) => query.isError),
    isFetching: read.some((query) => query.isFetching),
    refetch: () => Promise.all(read.map((query) => query.refetch())),
  }
}

/**
 * One quiet line (the web's `SavedDataNotice`) while a screen shows the phone's copy instead of a
 * fresh one: offline, where a refresh pauses and never fails, or when the refresh failed. It says
 * when the copy is from: a grade or a deadline of six days ago mustn't look like today's. Once
 * Campus Virtual's access has ended, it says that instead.
 */
export function SavedNotice({
  query,
  readAt = query.dataUpdatedAt,
  own = false,
}: {
  query: SavedQuery
  /** When it was read on Campus Virtual, where the API's answer can be older than itself. */
  readAt?: number
  /** CampusPulse's own data, not Campus Virtual's. */
  own?: boolean
}) {
  const { t } = useTranslation()
  const online = useOnline()
  const savedWhen = useSavedWhen()
  const ended = useAccessEnd({ enabled: !own }) !== null
  if (query.data === undefined || !query.dataUpdatedAt) return null
  if (ended) return <AccessEnded savedAt={readAt} />
  if (online && !query.isError) return null
  const when = savedWhen(readAt)
  return (
    <View style={styles.line} accessibilityLiveRegion="polite">
      <Icon name="history" size={20} color={color.onSurfaceVariant} />
      <Text style={[type.bodyM, styles.words]}>
        {t(online ? 'saved.unreachable' : 'saved.offline', { when })}
      </Text>
      {online ? (
        <Button
          label={t('activity.retry')}
          variant="text"
          size="sm"
          loading={query.isFetching}
          onPress={() => void query.refetch()}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainerHigh,
  },
  words: { flex: 1, color: color.onSurfaceVariant },
})
