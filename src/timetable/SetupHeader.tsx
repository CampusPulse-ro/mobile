import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { IconButton } from '@/components/Button'
import { color, radius, type } from '@/theme'

const STEPS = ['programme', 'group', 'subjects'] as const

/**
 * The top of each timetable setup step (a pushed flow, no nav bar): back, the flow's title, a
 * three-part progress bar, "Step n of 3", and the step's heading and explanation. Without a `step`
 * it is one page alone (the subjects, from Profile). `semester`: the coming one, when it is about that.
 */
export function SetupHeader({
  step,
  semester,
  heading,
  about,
}: {
  step?: 1 | 2 | 3
  semester?: number
  heading: string
  about?: string
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <View style={styles.bar}>
        {router.canGoBack() ? (
          <IconButton
            icon="arrowBack"
            label={t('setup.back')}
            onPress={() => router.back()}
            tint={color.onSurface}
          />
        ) : (
          <View style={styles.gap} />
        )}
        <Text style={[type.titleL, styles.ink]} numberOfLines={1}>
          {t('setup.title')}
        </Text>
      </View>
      {step ? (
        <View
          style={styles.progress}
          accessibilityRole="progressbar"
          accessibilityLabel={t('setup.stepOf', { step, steps: STEPS.length })}
          accessibilityValue={{ min: 1, max: STEPS.length, now: step }}
        >
          {STEPS.map((name, index) => (
            <View key={name} style={[styles.segment, index < step && styles.segmentDone]} />
          ))}
        </View>
      ) : null}
      {step || semester ? (
        <Text style={[type.labelL, styles.step]}>
          {[
            semester && t('setup.semester', { number: semester }),
            step && t('setup.stepOf', { step, steps: STEPS.length }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}
      <Text style={[type.headlineS, styles.ink]} accessibilityRole="header">
        {heading}
      </Text>
      {about ? <Text style={[type.bodyM, styles.muted]}>{about}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  header: { gap: 8, paddingBottom: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: -12, minHeight: 48 },
  gap: { width: 12 },
  progress: { flexDirection: 'row', gap: 4, marginTop: 4 },
  segment: {
    flex: 1,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.surfaceContainerHighest,
  },
  segmentDone: { backgroundColor: color.primary },
  step: { color: color.primary, marginTop: 8 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
