import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { useOnline } from '@/api/online'
import { color, radius, space, type } from '@/theme'

import { Icon } from './Icon'
import { Text } from './Text'

/**
 * Something is loading, and this is its skeleton. Offline nothing comes, and there is no copy of it
 * on the phone (that would show): then it says so instead of looking as if it still loaded.
 */
export function Waiting({
  label,
  style,
  children,
}: {
  /** What is loading, for TalkBack. */
  label: string
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const { t } = useTranslation()
  const online = useOnline()
  if (online)
    return (
      <View style={style} accessible accessibilityLabel={label}>
        {children}
      </View>
    )
  return <NotHere>{t('saved.missing')}</NotHere>
}

/** One quiet line about what isn't on the phone. */
export const NotHere = ({ children }: { children: string }) => (
  <View style={styles.line} accessibilityLiveRegion="polite">
    <Icon name="cloudOff" size={20} color={color.onSurfaceVariant} />
    <Text style={[type.bodyM, styles.words]}>{children}</Text>
  </View>
)

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  words: { flex: 1, color: color.onSurfaceVariant },
})
