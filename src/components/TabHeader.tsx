import { StyleSheet, View } from 'react-native'

import { color, type } from '@/theme'

import { AccountButton } from './Avatar'
import { Text } from './Text'

/**
 * A tab's title with the account avatar at its end (Profile opens from it), for the screens not
 * yet rebuilt with D's large top app bar.
 */
export function TabHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text
          style={[type.headlineM, styles.title]}
          accessibilityRole="header"
          maxFontSizeMultiplier={1.5}
        >
          {title}
        </Text>
        {subtitle ? <Text style={[type.bodyL, styles.subtitle]}>{subtitle}</Text> : null}
      </View>
      <View style={styles.account}>
        <AccountButton />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  text: { flex: 1, gap: 4, paddingTop: 4 },
  title: { color: color.onSurface },
  subtitle: { color: color.onSurfaceVariant },
  account: { marginTop: -4, marginRight: -8 },
})
