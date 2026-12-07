import { ScrollView, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color, type } from '@/theme'

/** S2: a plain tab, to check scroll positions are kept and tabs mount on first visit. */
export default function S2Deadlines() {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + 56, padding: 16, gap: 12 }}
    >
      <Text style={[type.headlineM, styles.ink]}>{'Deadlines'}</Text>
      {Array.from({ length: 60 }, (_, i) => (
        <Text key={i} style={[type.bodyL, styles.muted]}>{`Row ${i + 1}`}</Text>
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
