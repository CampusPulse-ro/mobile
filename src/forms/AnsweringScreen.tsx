import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useEffect, useEffectEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AnswerCard } from '@/activity/AnswerCard'
import { ApiError } from '@/api/client'
import { retryOnce } from '@/campusVirtual/api'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar } from '@/components/Snackbar'
import { BAR, TopAppBar } from '@/components/TopAppBar'
import { Waiting } from '@/components/Waiting'
import { haptic } from '@/design/haptics'
import { color, space } from '@/theme'

import { PagedAnswering, type Answerable, type AnswerPage } from './PagedAnswering'
import { openAnswers } from './start'

/**
 * The screen that answers a questionnaire or a feedback: reads its page (never a stored copy: it's
 * being answered), then `PagedAnswering`. One with a question CampusPulse can't show is
 * answered on Campus Virtual, and it says so.
 */
export function AnsweringScreen<P extends AnswerPage, D>({
  title,
  cvUrl,
  kind,
  onLeft,
}: {
  title: string
  cvUrl: string
  kind: Answerable<P, D>
  /** Closed, with or without having sent it: the activity may have changed. */
  onLeft: () => void
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const snackbar = useSnackbar()
  const start = useQuery({
    queryKey: ['answering', kind.key],
    gcTime: 0,
    staleTime: Infinity,
    refetchOnMount: 'always',
    retry: retryOnce,
    queryFn: ({ signal }) => openAnswers(kind, signal),
  })
  const close = () => {
    onLeft()
    router.back()
  }
  const sent = () => {
    haptic('success')
    // What it says instead is on its own screen.
    if (!kind.differs?.()) snackbar(t('forms.sent'))
    close()
  }
  const arrived = start.data === 'arrived' && !start.isRefetching
  const done = useEffectEvent(sent)
  useEffect(() => {
    if (arrived) done()
  }, [arrived])
  if (start.data && start.data !== 'arrived' && !start.isRefetching)
    return (
      <PagedAnswering
        title={title}
        cvUrl={cvUrl}
        start={start.data}
        kind={kind}
        onLeave={close}
        onSent={sent}
      />
    )
  const problem = start.error instanceof ApiError ? start.error.type : null
  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + BAR + space.sm }]}
      >
        {!start.isError ? (
          <Waiting label={t('forms.loading')} style={styles.content}>
            <Skeleton style={styles.question} />
            <Skeleton style={styles.question} />
          </Waiting>
        ) : problem === 'campus-virtual-questionnaire-unsupported' ||
          problem === 'campus-virtual-feedback-unsupported' ? (
          <AnswerCard lines={[t('forms.unsupported')]} action={null} cvUrl={cvUrl} />
        ) : problem === 'campus-virtual-not-allowed' ? (
          <AnswerCard lines={[t('forms.notAllowed')]} action={null} cvUrl={cvUrl} />
        ) : (
          <Banner
            tone="error"
            title={t('activity.loadFailed')}
            action={
              <Button
                label={t('activity.retry')}
                variant="text"
                onPress={() => void start.refetch()}
              />
            }
          >
            {t('activity.loadFailedAbout')}
          </Banner>
        )}
      </ScrollView>
      <TopAppBar title={title} onBack={close} backLabel={t('nav.back')} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { gap: space.lg, paddingHorizontal: space.lg },
  question: { height: 160, borderRadius: 20 },
})
