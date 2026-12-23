import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Skeleton } from '@/components/Skeleton'
import { space } from '@/theme'

import { Actions } from './assign/Actions'
import { PreviousAttempts } from './assign/Feedback'
import { Submission } from './assign/Submission'
import { CvOnlyCard } from './parts'
import type { ActivityInfo } from './useActivityInfo'

/**
 * An assignment on its activity screen: the submission as Campus Virtual has it, and while the
 * connection works, changing it and submitting it for grading (`Actions`). Its rules and the
 * submission come from one API read (`GET …/assignments/{id}`); its id from the assignments list.
 */
export function AssignmentView({
  info,
  cvUrl,
  now,
}: {
  info: ActivityInfo
  cvUrl: string
  now: number
}) {
  const { t } = useTranslation()
  const { assignment, assignments, ref, connected } = info
  const detail = assignment.data

  if (detail) {
    return (
      <View style={styles.view}>
        {assignment.isError ? (
          <Banner
            tone="warning"
            action={
              <Button
                label={t('activity.retry')}
                variant="text"
                onPress={() => void assignment.refetch()}
              />
            }
          >
            {t('activity.refreshFailed')}
          </Banner>
        ) : null}
        <Submission detail={detail} now={now} />
        {connected ? (
          <Actions courseId={detail.assignment.courseId} detail={detail} now={now} />
        ) : null}
        <PreviousAttempts detail={detail} cvUrl={cvUrl} />
      </View>
    )
  }
  if (!connected) return null
  // In the list but not found there (hidden, or the list is old): Campus Virtual shows it.
  if (assignments.data && !ref) return <CvOnlyCard modName="assign" cvUrl={cvUrl} />
  const failed = assignments.isError || assignment.isError
  if (failed) {
    return (
      <Banner
        tone="error"
        title={t('activity.loadFailed')}
        action={
          <Button
            label={t('activity.retry')}
            variant="text"
            onPress={() => void (ref ? assignment.refetch() : assignments.refetch())}
          />
        }
      >
        {t('activity.loadFailedAbout')}
      </Banner>
    )
  }
  return (
    <View style={styles.view} accessibilityLabel={t('activity.loading')} accessible>
      <Skeleton style={styles.card} />
      <Skeleton style={styles.line} />
      <Skeleton style={styles.field} />
    </View>
  )
}

const styles = StyleSheet.create({
  view: { gap: space.xl },
  card: { height: 120, borderRadius: 20 },
  line: { height: 20, width: '60%', borderRadius: 8 },
  field: { height: 140, borderRadius: 16 },
})
