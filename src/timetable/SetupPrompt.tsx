import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { ShapeBadge } from '@/components/Shape'
import { color, radius, type } from '@/theme'

import type { StudentSettings } from './api'

/**
 * Where the timetable would be when it can't be shown yet (the web's `SetupPrompt`): no group
 * chosen (a card that leads to setup), or a group that no longer applies (a banner saying why).
 */
export function SetupPrompt({ settings }: { settings: StudentSettings }) {
  const { t } = useTranslation()
  const router = useRouter()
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
  if (!settings.fromAnotherSemester && !settings.noLongerOffered) return null
  return (
    <Banner
      tone="info"
      action={
        <Button
          variant="text"
          size="sm"
          label={t('setup.prompt.pickAgain')}
          onPress={() => router.push('/setup')}
        />
      }
    >
      {settings.fromAnotherSemester
        ? t('setup.prompt.fromAnotherSemester')
        : t('setup.prompt.noLongerOffered')}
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
