import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { ShapeBadge } from '@/components/Shape'
import { color, radius, type } from '@/theme'

import { useSemester, type StudentSettings } from './api'
import { useCampusNow, useTimetableText } from './hooks'
import { needOn, stepHref } from './semesters'

/**
 * Where the timetable would be when it can't be shown yet (the web's `SetupPrompt`): no group
 * chosen (a card that leads to setup). Above it, when a semester still needs something of the
 * student: its group, or its subjects and lab times. `from` to `to`: the days on screen, which may
 * be the coming semester's.
 */
export function SetupPrompt({
  settings,
  from,
  to,
}: {
  settings: StudentSettings
  from: string
  to: string
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const text = useTimetableText()
  const now = useCampusNow()
  const current = useSemester()
  if (!settings.studyGroup) {
    return (
      <View style={styles.card}>
        <ShapeBadge shape="softBurst" size={56} fill={color.primaryContainer}>
          <Icon name="groups" color={color.onPrimaryContainer} />
        </ShapeBadge>
        <Text style={[type.titleL, styles.ink]} accessibilityRole="header">
          {t('setup.prompt.title')}
        </Text>
        <Text style={[type.bodyM, styles.muted]}>{t('setup.prompt.body')}</Text>
        <Button
          label={t('setup.prompt.action')}
          icon="arrowForward"
          onPress={() => router.push('/setup')}
          style={styles.action}
        />
      </View>
    )
  }
  const need = needOn(settings, current.data, { from, to, today: now.date })
  if (!need) return null
  const { what, coming, why } = need
  const semester = coming && { number: coming.number, date: text.dayMonth(coming.startsOn) }
  return (
    <Banner
      tone="info"
      action={
        <Button
          variant="text"
          size="sm"
          label={
            what === 'subjects'
              ? t('setup.prompt.chooseThem')
              : coming
                ? t('setup.prompt.pickAhead')
                : t('setup.prompt.pickAgain')
          }
          onPress={() => router.push(stepHref(what, coming))}
        />
      }
    >
      {semester
        ? what === 'group'
          ? t('setup.prompt.groupAhead', semester)
          : t('setup.prompt.subjectsAhead', semester)
        : what === 'group'
          ? t(`setup.prompt.${why ?? 'noLongerOffered'}`)
          : t('setup.prompt.subjects')}
    </Banner>
  )
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: radius.xlInc,
    backgroundColor: color.surfaceContainer,
    padding: 24,
  },
  ink: { color: color.onSurface, marginTop: 4 },
  muted: { color: color.onSurfaceVariant },
  action: { marginTop: 8 },
})
