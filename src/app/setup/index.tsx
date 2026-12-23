import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { accountName, useMe } from '@/auth'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { SectionTitle } from '@/components/List'
import { EmptyState, ErrorState, LoadingState } from '@/components/States'
import { Text } from '@/components/Text'
import { useSignOut } from '@/profile/SignOut'
import { color, radius, space, type } from '@/theme'
import { aheadOf, groupLabel, useProgrammes, useSemester, useSettings } from '@/timetable'
import { ChoiceList, ChoiceRow } from '@/timetable/Choice'
import { takePersonalEmailOffer } from '@/auth/personalEmail'
import { SetupHeader } from '@/timetable/SetupHeader'

/**
 * Setup step 1: the programme. Tapping one goes on to its years and groups. The group that the API
 * suggests for a semester whose timetable doesn't have the student's comes first, for them to say yes
 * to. `semester`: the coming one, whose setup leaves this semester's as it is.
 */
export default function ProgrammeStep() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { semester: id } = useLocalSearchParams<{ semester?: string }>()
  const settings = useSettings()
  const ahead = aheadOf(settings.data, id)
  const programmes = useProgrammes(ahead?.semesterId)
  const thisSemester = useSemester()
  const me = useMe()
  const { leave, question } = useSignOut()
  const current = (ahead ?? settings.data)?.studyGroup?.programmeCode
  const suggested = (ahead ?? settings.data)?.suggestedGroup ?? null
  const number = ahead?.number ?? thisSemester.data?.number
  const params = ahead ? { semester: ahead.semesterId } : {}
  // On a first run there's nowhere to go back to: Back asks before leaving the app.
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) return false
      setLeaving(true)
      return true
    })
    return () => sub.remove()
  }, [router])

  // Right after a first "Continue with UPT": the optional sign-in codes step, before the timetable.
  useEffect(() => {
    if (takePersonalEmailOffer()) router.push('/setup/codes')
  }, [router])

  let body
  if (programmes.isPending) {
    body = <LoadingState />
  } else if (programmes.isError && !programmes.data) {
    body = <ErrorState error={programmes.error} onRetry={() => void programmes.refetch()} />
  } else if (programmes.data.length === 0) {
    body = <EmptyState title={t('setup.noProgrammes')} about={t('setup.noProgrammesAbout')} />
  } else {
    body = (
      <ChoiceList>
        {programmes.data.map((programme, index) => (
          <ChoiceRow
            key={programme.code}
            role="button"
            title={programme.name}
            subtitle={programme.code}
            selected={programme.code === current}
            badge={programme.code === current ? t('setup.current') : undefined}
            first={index === 0}
            last={index === programmes.data.length - 1}
            onPress={() =>
              router.push({
                pathname: '/setup/group',
                params: { ...params, programme: programme.code },
              })
            }
          />
        ))}
      </ChoiceList>
    )
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}
      >
        <SetupHeader
          step={1}
          semester={ahead?.number}
          heading={t('setup.programme.heading')}
          about={ahead ? t('setup.ahead.about') : t('setup.programme.about')}
        />
        {suggested && number !== undefined ? (
          <>
            <View style={styles.suggested}>
              <Text style={[type.titleM, styles.ink]} accessibilityRole="header">
                {t('setup.suggested.title', { number })}
              </Text>
              <View>
                <Text style={[type.bodyL, styles.ink]}>
                  {t('profile.timetable.group', {
                    programme: suggested.programmeCode,
                    year: suggested.year,
                    group: groupLabel(suggested),
                  })}
                </Text>
                <Text style={[type.bodyM, styles.about]}>{suggested.programmeName}</Text>
              </View>
              <Button
                label={t('setup.suggested.yes')}
                icon="check"
                onPress={() =>
                  router.push({
                    pathname: '/setup/subjects',
                    params: { ...params, groupId: suggested.id },
                  })
                }
              />
            </View>
            <SectionTitle>{t('setup.suggested.other')}</SectionTitle>
          </>
        ) : null}
        {body}
        {/* Signed in with another account than they meant: the way out, before anything is set up. */}
        {settings.data && !settings.data.studyGroup && me.data ? (
          <View style={styles.account}>
            <Text style={[type.bodyM, styles.muted]}>
              {t('setup.signedInAs', { email: accountName(me.data) })}
            </Text>
            <Button label={t('setup.notYou')} variant="text" size="sm" onPress={leave} />
          </View>
        ) : null}
      </ScrollView>
      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t('setup.leave.title')}
        actions={
          <>
            <Button
              variant="text"
              label={t('setup.leave.leave')}
              onPress={() => BackHandler.exitApp()}
            />
            <Button
              variant="filled"
              label={t('setup.leave.stay')}
              onPress={() => setLeaving(false)}
            />
          </>
        }
      >
        {t('setup.leave.body')}
      </Dialog>
      {question}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    gap: space.md,
  },
  suggested: {
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.xlInc,
    backgroundColor: color.surfaceContainer,
  },
  ink: { color: color.onSurface },
  about: { color: color.onSurfaceVariant },
  account: { alignItems: 'center', marginTop: space.lg },
  muted: { color: color.onSurfaceVariant, textAlign: 'center' },
})
