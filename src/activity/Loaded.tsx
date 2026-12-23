import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { LoadFailed } from '@/components/LoadFailed'
import { SavedNotice } from '@/components/SavedNotice'
import { Skeleton } from '@/components/Skeleton'
import { Waiting } from '@/components/Waiting'
import { space } from '@/theme'

/**
 * A part of the activity screen that Campus Virtual answers on its own: its skeleton, what went
 * wrong with a way to try again, or the data, with a word when it's the copy from before.
 */
export function Loaded<T>({
  query,
  enabled,
  label,
  children,
}: {
  query: UseQueryResult<T>
  /** Not connected: only a stored copy shows. */
  enabled: boolean
  /** What is loading, for TalkBack. */
  label: string
  children: (data: T) => ReactNode
}) {
  if (query.data !== undefined)
    return (
      <View style={styles.view}>
        <SavedNotice query={query} />
        {children(query.data)}
      </View>
    )
  if (query.isError) return <LoadFailed onRetry={() => void query.refetch()} />
  return (
    <Waiting label={label} style={styles.view} enabled={enabled}>
      <Skeleton style={styles.line} />
      <Skeleton style={styles.card} />
    </Waiting>
  )
}

const styles = StyleSheet.create({
  view: { gap: space.lg },
  line: { height: 20, width: '66%', borderRadius: 8 },
  card: { height: 112, borderRadius: 20 },
})
