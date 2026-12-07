import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { coldStart, dbBytes, restoreAll, restoreTimetable, seed, storage } from '@/spike/cache'
import { color, type } from '@/theme'

/** S5: the query cache in SQLite, one row per query: seed, sizes, restore times. */
export default function CacheSpike() {
  const insets = useSafeAreaInsets()
  const [lines, setLines] = useState<string[]>([])
  const add = (s: string) => {
    console.log('SPIKE S5', s)
    setLines((l) => [...l, s])
  }
  useEffect(() => {
    void coldStart.then((r) =>
      add(
        `cold start: timetable ${r.found ? 'restored' : 'absent'} ${r.sinceJsStart} ms after the cache module loaded (query ${r.ms} ms); db ${(dbBytes() / 1e6).toFixed(2)} MB`,
      ),
    )
  }, [])
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16 }]}>
      <Text style={[type.titleL, styles.ink]}>{'S5 · SQLite cache'}</Text>
      <View style={styles.row}>
        <Btn
          label="Seed 12 courses"
          onPress={async () => {
            const r = await seed()
            add(
              `seed: ${r.ms} ms, json ${(r.json / 1e6).toFixed(2)} MB, db ${(r.bytes / 1e6).toFixed(2)} MB`,
            )
          }}
        />
        <Btn
          label="Restore"
          onPress={async () => {
            const a = await restoreTimetable()
            const b = await restoreAll()
            add(`restore timetable ${a.ms} ms; all ${b.queries} queries ${b.ms} ms`)
          }}
        />
        <Btn
          label="Clear"
          onPress={async () => {
            await storage.clearAsync()
            add(`cleared; db ${(dbBytes() / 1e6).toFixed(2)} MB`)
          }}
        />
      </View>
      {lines.map((l, i) => (
        <Text key={i} style={[type.bodyM, styles.muted]}>
          {l}
        </Text>
      ))}
    </View>
  )
}

function Btn({ label, onPress }: { label: string; onPress: () => void | Promise<void> }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => void onPress()} style={styles.button}>
      <Text style={[type.labelL, { color: color.onPrimary }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface, padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  button: {
    backgroundColor: color.primary,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
})
