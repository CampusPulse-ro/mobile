import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { IconButton } from '@/components/Button'
import { Text } from '@/components/Text'
import { useConnected } from '@/courses/api'
import { useUnread } from '@/messages/api'
import { color, type } from '@/theme'

/** The bell in the tabs' app bars: opens the inbox, named with how many are unread in it. */
export function Bell() {
  const { t } = useTranslation()
  const router = useRouter()
  const { connected } = useConnected()
  const count = useUnread({ enabled: connected }).data?.notifications ?? 0
  return (
    <View>
      <IconButton
        icon={count > 0 ? 'notificationsFill' : 'notifications'}
        label={count > 0 ? t('notif.bellUnread', { count }) : t('notif.title')}
        onPress={() => router.push('/notifications')}
      />
      {count > 0 ? (
        <View style={styles.badge} pointerEvents="none" importantForAccessibility="no">
          <Text style={styles.text} maxFontSizeMultiplier={1.3}>
            {count > 99 ? '99+' : String(count)}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    left: 22,
    top: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.error,
  },
  text: { ...type.labelS, color: color.onError, lineHeight: 16 },
})
