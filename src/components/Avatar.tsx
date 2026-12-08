import { useRouter } from 'expo-router'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import { useMe, type Me } from '@/auth'
import { flights, measure } from '@/flight/store'
import { useFlightOrigin } from '@/flight/useFlightOrigin'
import { color } from '@/theme'

import { Text } from './Text'

/** "Sebastian Boghiu" → "SB", "ana" → "AN" (the web's `getInitials`). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

/** The account's initials on a circle (the account has no picture). */
export function Avatar({ user, size }: { user: Me | null | undefined; size: number }) {
  return (
    <View
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        style={[styles.initials, { fontSize: Math.round(size * 0.4) }]}
        maxFontSizeMultiplier={1}
      >
        {user ? initialsOf(user.displayName || user.email || '') : ''}
      </Text>
    </View>
  )
}

/**
 * The account avatar at the end of a top-level screen's app bar (as in Google's apps): opens
 * Profile, which grows out of it (a flight from the circle).
 */
export function AccountButton() {
  const { t } = useTranslation()
  const router = useRouter()
  const me = useMe()
  const ref = useRef<View>(null)
  const whenBack = useFlightOrigin()
  const open = async () => {
    const rect = await measure(ref.current)
    if (!rect) {
      router.push('/profile')
      return
    }
    flights.open({
      origin: {
        key: 'account',
        rect,
        radius: rect.width / 2,
        fill: color.primaryFixedDim,
        whenBack,
      },
      toFill: color.surface,
      onHandOver: () => router.push('/profile'),
    })
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('nav.profile')}
      onPress={() => void open()}
      hitSlop={8}
      style={styles.button}
    >
      <View
        ref={(view) => {
          ref.current = view
          // A close from Profile lands back on the avatar (every tab's is in the same place).
          if (view) flights.register('account', view)
        }}
        collapsable={false}
      >
        <Avatar user={me.data} size={32} />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  avatar: {
    backgroundColor: color.primaryFixedDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: 'RobotoFlex-SemiBold',
    color: color.onPrimaryFixed,
    includeFontPadding: false,
  },
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
})
