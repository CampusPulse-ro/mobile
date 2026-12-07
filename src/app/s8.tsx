import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Pager } from '@/components/Pager'
import { addDays, mondayOf } from '@/shared/timetable/dates'
import { gridHours } from '@/shared/timetable/model'
import { campusNow, classesAround, looks } from '@/spike/fixtures'
import { useGridText } from '@/spike/gridText'
import { fmt, useFrameMeter } from '@/spike/perf'
import { setRaise, type RaiseMode } from '@/spike/raise'
import { color, type } from '@/theme'
import { DayHeader, HOUR, WeekGrid } from '@/timetable/week/Grid'
import type { CellVariant } from '@/timetable/week/cells'

const MODES: RaiseMode[] = ['all', 'shadow', 'sheen', 'native', 'flat']

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** S8: a full week of raised cells + the now line, swiped week to week, frames counted. */
export default function WeekPerf() {
  const insets = useSafeAreaInsets()
  const now = useMemo(campusNow, [])
  const classes = useMemo(() => classesAround(now.date, -10, 10), [now.date])
  const text = useGridText()
  const [week, setWeek] = useState(0)
  const [variant, setVariant] = useState<CellVariant>('plus')
  const [mode, setMode] = useState<RaiseMode>('all')
  const nextMode = () => {
    const next = MODES[(MODES.indexOf(mode) + 1) % MODES.length]
    setRaise(next)
    setMode(next)
  }
  const meter = useFrameMeter()
  const [busy, setBusy] = useState(false)
  const monday = mondayOf(now.date)
  const daysOf = (w: number) => [0, 1, 2, 3, 4].map((i) => addDays(monday, w * 7 + i))
  const hours = gridHours(classes)
  const height = ((hours.to - hours.from) / 60) * HOUR + 16

  const run = async () => {
    setBusy(true)
    meter.start()
    for (let i = 1; i <= 10; i++) {
      setWeek(i % 2 ? 1 : 0)
      await wait(700)
    }
    meter.stop((r) => console.log('SPIKE S8', variant, mode, JSON.stringify(r)))
    setBusy(false)
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Text style={[type.titleL, styles.ink]}>{`S8 · Week ${11 + week}`}</Text>
        <View style={styles.actions}>
          <Btn label={variant} onPress={() => setVariant(variant === 'plus' ? 'd' : 'plus')} />
          <Btn label={mode} onPress={nextMode} />
          <Btn label={busy ? '…' : 'Run 10'} onPress={() => void run()} />
        </View>
      </View>
      <Text style={[type.bodyS, styles.muted, styles.pad]}>{fmt(meter.report)}</Text>
      <DayHeader days={daysOf(week)} now={now} text={text} />
      <ScrollView>
        <Pager
          key={mode}
          index={week}
          onIndexChange={setWeek}
          min={-10}
          max={10}
          style={{ height }}
          renderPage={(w) => (
            <WeekGrid
              days={daysOf(w)}
              classes={classes}
              lite={mode === 'flat'}
              looks={looks}
              semester={null}
              now={now}
              variant={variant}
              text={text}
              header={false}
            />
          )}
        />
      </ScrollView>
    </View>
  )
}

function Btn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.button}>
      <Text style={[type.labelL, styles.onSecondary]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  actions: { flexDirection: 'row', gap: 8 },
  pad: { paddingHorizontal: 16, paddingBottom: 8 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  onSecondary: { color: color.onSecondaryContainer },
  button: {
    backgroundColor: color.secondaryContainer,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
})
