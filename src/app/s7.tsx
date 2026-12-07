import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View, type TextLayoutEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color, type } from '@/theme'

const SAMPLE = 'Software verification and validation 0123456789'
const ROLES = [
  'displayS',
  'headlineM',
  'headlineS',
  'titleL',
  'titleM',
  'bodyL',
  'bodyM',
  'bodyS',
  'labelL',
  'labelM',
  'labelS',
] as const

/** S7: Roboto Flex's static cuts: each role's line box and the sample's width, to compare with the web. */
export default function FontSpike() {
  const insets = useSafeAreaInsets()
  const [m, setM] = useState<Record<string, string>>({})
  const measure = (key: string) => (e: TextLayoutEvent) => {
    const l = e.nativeEvent.lines[0]
    if (!l) return
    const s = `w ${l.width.toFixed(1)} h ${l.height.toFixed(1)} asc ${l.ascender.toFixed(1)} desc ${l.descender.toFixed(1)} cap ${l.capHeight.toFixed(1)} x ${l.xHeight.toFixed(1)}`
    if (m[key] !== s) {
      console.log('SPIKE S7', key, s)
      setM((prev) => ({ ...prev, [key]: s }))
    }
  }
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + 16, padding: 16, gap: 10 }}
    >
      {ROLES.map((r) => (
        <View key={r}>
          <View style={styles.measure}>
            <Text style={[type[r], styles.ink]} onTextLayout={measure(r)} numberOfLines={1}>
              {SAMPLE}
            </Text>
          </View>
          <Text
            style={[type.bodyS, styles.muted]}
          >{`${r} ${type[r].fontFamily} ${type[r].fontSize}/${type[r].lineHeight}: ${m[r] ?? '…'}`}</Text>
        </View>
      ))}
      {(
        ['RobotoFlexNarrow-Bold', 'RobotoFlexNarrow-SemiBold', 'RobotoFlexNarrow-Medium'] as const
      ).map((f) => (
        <View key={f}>
          <View style={styles.measure}>
            <Text
              style={[styles.narrow, { fontFamily: f }]}
              onTextLayout={measure(f)}
              numberOfLines={1}
            >
              {'OROLOGERIE B528A VVHS 14:00–16:00'}
            </Text>
          </View>
          <Text style={[type.bodyS, styles.muted]}>{`${f} 14/18: ${m[f] ?? '…'}`}</Text>
        </View>
      ))}
      <Text style={[type.bodyL, styles.ink]}>
        {'Ș ț ă â î Ă Î — “quotes” 08:00–10:00 · 1 234 567,89 →'}
      </Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  measure: { flexDirection: 'row' },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  narrow: { fontSize: 14, lineHeight: 18, color: color.onSurface, includeFontPadding: false },
})
