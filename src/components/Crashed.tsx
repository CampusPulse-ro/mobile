import type { ErrorBoundaryProps } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { forgetStoredCache, queryClient } from '@/api/queryClient'
import { color, space, type } from '@/theme'

import { Button } from './Button'
import { Text } from './Text'

/** Broken again this soon after starting again: it isn't by chance. */
const SOON = 30_000
let startedAgainAt = 0

/**
 * An error while a screen was drawn (expo-router's error boundary). Starting again keeps the saved
 * copies: the student may be offline, and they are all there is then. When it breaks again at once,
 * one of them is probably what breaks it, and would at every start until it expires: then they are
 * dropped and loaded anew. What the student hasn't sent stays, always.
 */
export function Crashed({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [atOnce] = useState(() => Date.now() - startedAgainAt < SOON)
  useEffect(() => {
    // It may have happened before the first screen.
    void SplashScreen.hideAsync().catch(() => undefined)
    console.warn('[app] a screen broke:', error.message)
  }, [error])
  const startAgain = async () => {
    setBusy(true)
    if (atOnce) {
      queryClient.clear()
      await forgetStoredCache().catch(() => undefined)
    }
    startedAgainAt = Date.now()
    setBusy(false)
    await retry()
  }
  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={[type.headlineS, styles.ink]}>
        {t('crashed.title')}
      </Text>
      <Text style={[type.bodyL, styles.muted]}>
        {t(atOnce ? 'crashed.bodyAnew' : 'crashed.body')}
      </Text>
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
