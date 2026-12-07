import { Link } from 'expo-router'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { LoadingIndicator, ShapeBadge } from '@/components/Shape'
import { color, radius, type } from '@/theme'

const SPIKES = [
  ['/s1', 'S1', 'Flights: a row grows into its screen, and back'],
  ['/s2', 'S2', 'Headless tabs, our nav bar, Today ↔ Week'],
  ['/s3', 'S3', 'Our sheet: detents, scroll hand-off, keyboard'],
  ['/s4', 'S4', 'PDF: Android renderer vs pdf.js (DOM)'],
  ['/s5', 'S5', 'Query cache in SQLite'],
  ['/s6', 'S6', 'DOM components via EAS Update; MathJax SVG'],
  ['/s7', 'S7', 'Roboto Flex static cuts'],
  ['/s8', 'S8', 'A week of raised cells, swiped'],
  ['/s9', 'S9', 'Document scanner; photos → PDF'],
] as const

/** The spike build's home: one row per spike (issue #76). */
export default function Spikes() {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + 24, padding: 16, gap: 2 }}
    >
      <View style={styles.head}>
        <ShapeBadge shape="cookie9" size={56} fill={color.primaryContainer} />
        <Text style={[type.headlineM, styles.ink]}>{'D spikes'}</Text>
        <LoadingIndicator size={40} />
      </View>
      {SPIKES.map(([href, code, about], i) => (
        <Link
          key={href}
          href={href}
          style={[styles.row, i === 0 && styles.first, i === SPIKES.length - 1 && styles.last]}
        >
          <Text style={[type.titleM, styles.ink]}>{`${code}  `}</Text>
          <Text style={[type.bodyL, styles.muted]}>{about}</Text>
        </Link>
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingBottom: 24 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  row: { backgroundColor: color.surfaceContainer, padding: 18, borderRadius: radius.xs },
  first: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  last: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
})
