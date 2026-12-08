import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'

import { LoadingIndicator } from '@/components/Shape'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import { useConnectingAfterUpt } from './afterUpt'

/**
 * "Connecting Campus Virtual…" over the app while the connect that follows a UPT sign-in or link
 * runs (`afterUpt.ts`): Campus Virtual's page opens over it, and it stays until the API has the
 * answer.
 */
export function ConnectingAfterUpt() {
  const { t } = useTranslation()
  const connecting = useConnectingAfterUpt()
  if (!connecting) return null
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
      style={styles.cover}
      accessibilityLiveRegion="polite"
    >
      <View
        style={styles.box}
        accessible
        accessibilityLabel={t('campusVirtual.connectingAfterUpt')}
      >
        <LoadingIndicator />
        <Text style={[type.titleM, styles.ink]}>{t('campusVirtual.connectingAfterUpt')}</Text>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  cover: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surface,
  },
  box: { alignItems: 'center', gap: space.lg, paddingHorizontal: space.xl },
  ink: { color: color.onSurface, textAlign: 'center' },
})
