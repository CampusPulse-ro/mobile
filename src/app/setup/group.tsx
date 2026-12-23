import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { EmptyState, ErrorState, LoadingState } from '@/components/States'
import { Button } from '@/components/Button'
import { color, space, type } from '@/theme'
import { aheadOf, useProgrammes, useSettings } from '@/timetable'
import { Chip } from '@/timetable/Choice'
import { SetupHeader } from '@/timetable/SetupHeader'

/** Setup step 2: the year, then the study group within it; `semester`: in the coming one. */
export default function GroupStep() {
  const { t } = useTranslation()
  const router = useRouter()
  const { programme: code, semester: id } = useLocalSearchParams<{
    programme?: string
    semester?: string
  }>()
  const settings = useSettings()
  const ahead = aheadOf(settings.data, id)
  const programmes = useProgrammes(ahead?.semesterId)
  const insets = useSafeAreaInsets()
  const [chosenYear, setChosenYear] = useState<number | null>(null)
  const [chosenGroup, setChosenGroup] = useState<string | null>(null)

  const programme = programmes.data?.find((p) => p.code === code)
  const years = programme?.years ?? []
  // Start from the student's current group when it's in this programme, or the only option.
  const current = (ahead ?? settings.data)?.studyGroup
  const currentHere = current && current.programmeCode === code ? current : null
  const year =
    chosenYear ?? currentHere?.year ?? (years.length === 1 ? (years[0]?.year ?? null) : null)
  const groups = years.find((y) => y.year === year)?.groups ?? []
  const groupId =
    chosenGroup ??
    (currentHere && groups.some((g) => g.id === currentHere.id) ? currentHere.id : null) ??
    (groups.length === 1 ? (groups[0]?.id ?? null) : null)

  let body
  if (programmes.isPending) {
    body = <LoadingState />
  } else if (programmes.isError && !programmes.data) {
    body = <ErrorState error={programmes.error} onRetry={() => void programmes.refetch()} />
  } else if (!programme || years.length === 0) {
    body = <EmptyState title={t('setup.group.noGroups')} />
  } else {
    body = (
      <>
        <Text style={styles.label}>{t('setup.group.year')}</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {years.map((y) => (
            <Chip
              key={y.year}
              label={t('setup.group.yearN', { year: y.year })}
              selected={y.year === year}
              onPress={() => {
                setChosenYear(y.year)
                setChosenGroup(null)
              }}
            />
          ))}
        </View>

        {year !== null ? (
          <>
            <Text style={styles.label}>{t('setup.group.group')}</Text>
            <Text style={styles.hint}>{t('setup.group.groupAbout')}</Text>
            <View style={styles.chips} accessibilityRole="radiogroup">
              {groups.map((group) => (
                <Chip
                  key={group.id}
                  label={group.series ? `${group.series} ${group.label}` : group.label}
                  selected={group.id === groupId}
                  onPress={() => setChosenGroup(group.id)}
                />
              ))}
            </View>
          </>
        ) : (
          <Text style={styles.hint}>{t('setup.group.pickYear')}</Text>
        )}
      </>
    )
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <SetupHeader
          step={2}
          semester={ahead?.number}
          heading={t('setup.group.heading')}
          about={programme?.name}
        />
        {body}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        {groupId ? (
          <Button
            label={t('setup.continue')}
            onPress={() =>
              router.push({
                pathname: '/setup/subjects',
                params: { groupId, ...(ahead ? { semester: ahead.semesterId } : {}) },
              })
            }
          />
        ) : null}
        <Text style={styles.hint}>{t('setup.group.next')}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  screen: { flex: 1, backgroundColor: color.surface },
  label: {
    ...type.labelL,
    color: color.primary,
    fontFamily: 'RobotoFlex-SemiBold',
    marginTop: space.md,
  },
  hint: { ...type.bodyS, color: color.onSurfaceVariant },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  footer: {
    backgroundColor: color.surfaceContainer,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    gap: space.sm,
  },
})
