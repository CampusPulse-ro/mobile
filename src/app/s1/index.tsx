import { FlashList } from '@shopify/flash-list'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { SubjectAvatar } from '@/components/Shape'
import { flights, measure, useFlightHole } from '@/flight/store'
import { useFlightOrigin } from '@/flight/useFlightOrigin'
import { autoClose } from '@/spike/autoClose'
import { fmt, useFrameMeter, type FrameReport } from '@/spike/perf'
import { color, radius, type } from '@/theme'

const ROWS = Array.from({ length: 200 }, (_, i) => ({
  id: String(i),
  title: `Lab ${(i % 14) + 1}: ${['Mutation testing report', 'Kinematics problem set', 'Unit tests', 'Design review'][i % 4]}`,
  course: ['SSV', 'VVHS', 'MSA', 'CAD', 'DD'][i % 5],
  tone: (i % 8) + 1,
}))
type Row = (typeof ROWS)[number]

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
function until(test: () => boolean, timeout = 5000) {
  return new Promise<boolean>((resolve) => {
    const t0 = Date.now()
    const tick = () => {
      if (test()) resolve(true)
      else if (Date.now() - t0 > timeout) resolve(false)
      else setTimeout(tick, 16)
    }
    tick()
  })
}

/** S1: a long list whose rows open their screen with a flight, and close back into the row. */
export default function FlightList() {
  const router = useRouter()
  const whenBack = useFlightOrigin()
  const insets = useSafeAreaInsets()
  const meter = useFrameMeter()
  const [runs, setRuns] = useState<FrameReport[]>([])
  const [running, setRunning] = useState(false)
  const list = useRef<{ scrollToOffset: (o: { offset: number; animated: boolean }) => void }>(null)

  const open = async (row: Row) => {
    const view = flights.view(`s1-${row.id}`)
    const rect = await measure(view)
    if (!rect) {
      router.push({ pathname: '/s1/[id]', params: { id: row.id } })
      return
    }
    flights.open({
      origin: {
        key: `s1-${row.id}`,
        rect,
        radius: radius.xs,
        fill: color.surfaceContainer,
        content: <RowContent row={row} />,
        whenBack,
      },
      toFill: color.surface,
      onHandOver: () => router.push({ pathname: '/s1/[id]', params: { id: row.id } }),
    })
  }

  const auto = async () => {
    setRunning(true)
    const out: FrameReport[] = []
    for (let i = 0; i < 20; i++) {
      const row = ROWS[(i * 3) % 12]
      meter.start()
      await open(row)
      await until(() => flights.get()?.phase === 'open')
      await wait(500)
      autoClose.run()
      await until(() => flights.get() == null)
      await wait(150)
      await new Promise<void>((resolve) =>
        meter.stop((r) => {
          out.push(r)
          resolve()
        }),
      )
      await wait(300)
    }
    setRuns(out)
    console.log('SPIKE S1', JSON.stringify(out))
    setRunning(false)
  }

  useEffect(() => () => autoClose.set(null), [])

  const worst = runs.length ? Math.max(...runs.map((r) => r.dropped)) : 0
  const mean = runs.length ? runs.reduce((a, r) => a + r.dropped, 0) / runs.length : 0
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Text style={[type.titleL, styles.ink]}>{'S1 · Flights'}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void auto()}
          disabled={running}
          style={styles.button}
        >
          <Text style={[type.labelL, styles.onPrimary]}>{running ? 'Running…' : 'Auto 20'}</Text>
        </Pressable>
      </View>
      <Text style={[type.bodyS, styles.muted, styles.pad]}>
        {runs.length
          ? `20 flights (open + close): dropped mean ${mean.toFixed(1)}, worst ${worst}. Last: ${fmt(runs[runs.length - 1])}`
          : 'Tap a row, or Auto 20 (opens and closes 20 rows while counting frames).'}
      </Text>
      <FlashList
        ref={list as never}
        data={ROWS}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.content}
        renderItem={({ item, index }) => (
          <FlightRow row={item} first={index === 0} onPress={() => void open(item)} />
        )}
      />
    </View>
  )
}

function FlightRow({ row, first, onPress }: { row: Row; first: boolean; onPress: () => void }) {
  const key = `s1-${row.id}`
  const hole = useFlightHole(key)
  return (
    <Pressable
      ref={(v) => flights.register(key, v)}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={row.title}
      style={[styles.row, first && styles.firstRow, hole && styles.hole]}
    >
      <RowContent row={row} />
    </Pressable>
  )
}

function RowContent({ row }: { row: Row }) {
  return (
    <View style={styles.rowContent}>
      <SubjectAvatar short={row.course} tone={row.tone} shape="cookie9" size={40} />
      <View style={styles.rowText}>
        <Text style={[type.bodyL, styles.ink]} numberOfLines={1}>
          {row.title}
        </Text>
        <Text style={[type.bodyM, styles.muted]} numberOfLines={1}>
          {'Due Mon 14 Dec, 23:59'}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  pad: { paddingHorizontal: 16, paddingBottom: 8 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  onPrimary: { color: color.onPrimary },
  button: {
    backgroundColor: color.primary,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  row: { backgroundColor: color.surfaceContainer, borderRadius: radius.xs, marginBottom: 2 },
  firstRow: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  hole: { opacity: 0 },
  rowContent: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, minHeight: 72 },
  rowText: { flex: 1 },
})
