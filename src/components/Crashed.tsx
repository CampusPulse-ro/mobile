import type { ErrorBoundaryProps } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { forgetStoredCache, queryClient } from '@/api/queryClient'
import { color, space, type } from '@/theme'

import { Button } from './Button'
import { Text } from './Text'

/**
 * An error while a screen was drawn (expo-router's error boundary). A saved copy can be what breaks
 * it, and would again at every start until it expires: starting again drops what can be loaded
 * anew. What the student hasn't sent stays.
 */
export function Crashed({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    // It may have happened before the first screen.
    void SplashScreen.hideAsync().catch(() => undefined)
    console.warn('[app] a screen broke:', error.message)
  }, [error])
  const startAgain = async () => {
    setBusy(true)
    await forgetStoredCache().catch(() => undefined)
    queryClient.clear()
    setBusy(false)
    await retry()
  }
  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={[type.headlineS, styles.ink]}>
        {t('crashed.title')}
      </Text>
      <Text style={[type.bodyL, styles.muted]}>{t('crashed.body')}</Text>
      <Button
        label={t('crashed.again')}
        icon="refresh"
        size="lg"
        loading={busy}
        onPress={() => void startAgain()}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    gap: space.lg,
    padding: space.xl,
    backgroundColor: color.surface,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
