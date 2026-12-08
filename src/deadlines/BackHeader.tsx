import { useRouter, type Href } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { color, space, type } from '@/design/legacy'

/**
 * Back, then the screen's title (and a second line). `fallback` when there's nothing to go back to.
 * The own-deadline screens' header until they become a sheet in D.
 */
export function BackHeader({
  title,
  subtitle,
  large = false,
  fallback,
}: {
  title: string
  subtitle?: string
  large?: boolean
  fallback: Href
}) {
  const { t } = useTranslation()
  const router = useRouter()
  return (
    <View style={styles.titleRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('assignments.back')}
        onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Text style={styles.backText}>{'‹'}</Text>
      </Pressable>
      <View style={styles.titleText}>
        <Text accessibilityRole="header" style={large ? styles.titleLarge : styles.title}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: space.xs },
  back: { width: 44, height: 44, justifyContent: 'center', marginLeft: -space.sm },
  backText: { ...type.title, color: color.ink, paddingLeft: space.sm },
  pressed: { opacity: 0.6 },
  titleText: { flex: 1 },
  title: { ...type.heading, color: color.ink },
  titleLarge: { ...type.title, color: color.ink },
  subtitle: { ...type.bodySmall, color: color.inkSoft },
})
