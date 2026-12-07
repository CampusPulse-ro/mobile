import { useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useFadeIn } from '@/components/Shape'
import { Pager } from '@/components/Pager'
import { addDays, mondayOf } from '@/shared/timetable/dates'
import { classesOn, gridHours, shortOf } from '@/shared/timetable/model'
import { designOptions } from '@/spike/designOptions'
import { campusNow, classesAround, looks } from '@/spike/fixtures'
import { useGridText } from '@/spike/gridText'
import { registerCellLook } from '@/tabs/CellFlights'
import { RevealClip } from '@/tabs/RevealClip'
import { tabTransition, useTabTransition } from '@/tabs/transition'
import { color, type } from '@/theme'
import { cellLook } from '@/timetable/week/cells'
import { DayHeader, HOUR, WeekGrid } from '@/timetable/week/Grid'

/** S2's Week: the calendar Today grows into (or its cells fly into). */
export default function S2Week() {
  const insets = useSafeAreaInsets()
  const now = useMemo(campusNow, [])
  const classes = useMemo(() => classesAround(now.date, -4, 4), [now.date])
  const text = useGridText()
  const [week, setWeek] = useState(0)
  const t = useTabTransition()
  const monday = mondayOf(now.date)
  const daysOf = (w: number) => [0, 1, 2, 3, 4].map((i) => addDays(monday, w * 7 + i))
  const hours = gridHours(classes)
  const height = ((hours.to - hours.from) / 60) * HOUR + 16
  const flyingCells = t?.variant === 'cells' ? new Set(t.rows.keys()) : undefined
  const gridFade = useFadeIn(!(t?.variant === 'cells' && t.to === 'week' && !t.weekReady))

  // Today's classes' looks, for the cells variant's flying copies.
  useEffect(() => {
    for (const c of classesOn(classes, now.date)) {
      const look = cellLook(looks.get(shortOf(c.o))?.tone ?? 4, false, designOptions.cells)
      registerCellLook({
        key: c.key,
        title: c.o.subject,
        short: shortOf(c.o),
        cellFill: look.fill,
        cellInk: look.ink,
      })
    }
  }, [classes, now.date])

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={[type.headlineM, styles.ink]} accessibilityRole="header">
          {`Week ${11 + week}`}
        </Text>
        <Text style={[type.bodyL, styles.muted]}>{'7 to 11 December, this week'}</Text>
      </View>
      <RevealClip>
        <Animated.View style={[styles.body, t?.variant === 'cells' ? gridFade : null]}>
          <DayHeader days={daysOf(week)} now={now} text={text} />
          <ScrollView
            onLayout={() => {
              if (tabTransition.get()?.to === 'week' || tabTransition.get()?.from === 'week')
                requestAnimationFrame(() => tabTransition.weekReady())
            }}
          >
            <Pager
              index={week}
              onIndexChange={setWeek}
              min={-4}
              max={4}
              style={{ height }}
              renderPage={(w) => (
                <WeekGrid
                  days={daysOf(w)}
                  classes={classes}
                  looks={looks}
                  semester={null}
                  now={now}
                  variant={designOptions.cells}
                  text={text}
                  header={false}
                  register={
                    w === week ? (key, v) => tabTransition.register(`week:${key}`, v) : undefined
                  }
                  hidden={w === week ? flyingCells : undefined}
                />
              )}
            />
          </ScrollView>
        </Animated.View>
      </RevealClip>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  header: { paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12 },
  body: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
