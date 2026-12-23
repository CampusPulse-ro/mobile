import { memo, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Icon } from '@/components/Icon'
import type { Semester } from './api'
import {
  classesOn,
  dayOffOf,
  gridHours,
  lanesOf,
  phaseOf,
  shortOf,
  type Cls,
  type Now,
  type SubjectLook,
} from '@/shared/timetable/model'
import { Text } from '@/components/Text'
import { color, type } from '@/theme'

import { Cell, hourLabel } from './Cell'

export const HOUR = 48
export const TIME_COLUMN = 30

export interface GridText {
  weekdayShort: (date: string) => string
  dayNumber: (date: string) => string
  /** A day column's header for TalkBack: "Tuesday 8 December, today". */
  dayLabel: (date: string) => string
  kindShort: (c: Cls) => string
  noRoom: string
  dayOffName: (date: string) => string | null
  cellLabel: (c: Cls) => string
}

/**
 * The week as a calendar (the web's `WeekGrid`, phone size: 48 dp an hour, a 30 dp time column).
 * Overlapping classes share their day's column in lanes; the now line runs across today's column, and
 * stops at a class, where only its dot shows (the class shades what has gone of it): across one, it
 * looked like the class was struck out.
 */
export const WeekGrid = memo(function WeekGrid({
  days,
  classes,
  looks,
  semester,
  now,
  text,
  lifted = null,
  onOpen,
  header = true,
  register,
  lite = false,
}: {
  days: string[]
  classes: Cls[]
  looks: Map<string, SubjectLook>
  semester: Semester | null | undefined
  now: Now
  text: GridText
  lifted?: string | null
  onOpen?: (c: Cls, view: View | null) => void
  header?: boolean
  /** Registers each cell's view and each day column's view (Today ↔ Week, flights). */
  register?: (key: string, view: View | null) => void
  lite?: boolean
}) {
  const hours = gridHours(classes)
  const top = (minutes: number) => ((minutes - hours.from) / 60) * HOUR
  const showNow = now.minutes >= hours.from && now.minutes <= hours.to
  const hourMarks = Array.from(
    { length: (hours.to - hours.from) / 60 + 1 },
    (_, i) => hours.from / 60 + i,
  )
  return (
    <View>
      {header ? <DayHeader days={days} now={now} text={text} /> : null}
      <View style={[styles.body, { height: top(hours.to) + 8 }]}>
        {/* The hour marks are for the eye; each cell says its own times. */}
        {hourMarks.map((h) => (
          <View
            key={h}
            style={[styles.hour, { top: top(h * 60) }]}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Text style={styles.hourText} maxFontSizeMultiplier={1.3}>
              {hourLabel(h)}
            </Text>
            <View style={styles.hourLine} />
          </View>
        ))}
        <View style={styles.columns}>
          {days.map((d) => {
            const dayClasses = classesOn(classes, d)
            const offName = dayClasses.length === 0 ? text.dayOffName(d) : null
            const off = dayClasses.length === 0 ? dayOffOf(semester, d) : null
            const lanes = lanesOf(dayClasses)
            const isToday = d === now.date
            return (
              <View
                key={d}
                style={styles.column}
                ref={register ? (v) => register(`col:${d}`, v) : undefined}
                collapsable={false}
              >
                {off ? (
                  <View style={styles.off}>
                    <View style={styles.offLabel}>
                      <Icon
                        name={off.kind === 'holiday' ? 'celebration' : 'weekend'}
                        size={18}
                        color={color.onSurfaceVariant}
                      />
                      {offName ? (
                        <Text style={[type.labelL, styles.offText]} numberOfLines={1}>
                          {offName}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : null}
                {dayClasses.map((c) => {
                  const lane = lanes.get(c.key) ?? { lane: 0, lanes: 1 }
                  const phase = phaseOf(c, now)
                  return (
                    <Cell
                      key={c.key}
                      c={c}
                      tone={looks.get(shortOf(c.o))?.tone ?? 4}
                      phase={phase}
                      elapsed={phase === 'now' ? (now.minutes - c.start) / (c.end - c.start) : 0}
                      top={top(c.start) + 1}
                      height={top(c.end) - top(c.start) - 3}
                      lane={lane}
                      lifted={lifted === c.key}
                      register={register ? (key, v) => register(`cell:${key}`, v) : undefined}
                      lite={lite}
                      kindShort={text.kindShort(c)}
                      noRoom={text.noRoom}
                      label={text.cellLabel(c)}
                      onPress={onOpen}
                    />
                  )
                })}
                {isToday && showNow ? (
                  <>
                    <View
                      pointerEvents="none"
                      style={[styles.nowLine, { top: top(now.minutes) - 1 }]}
                    />
                    <View
                      pointerEvents="none"
                      style={[styles.nowDot, { top: top(now.minutes) - 6 }]}
                    />
                  </>
                ) : null}
              </View>
            )
          })}
        </View>
      </View>
    </View>
  )
})

/** The weekday names and dates above the columns; today's date on a primary circle. */
export function DayHeader({
  days,
  now,
  text,
  children,
}: {
  days: string[]
  now: Now
  text: Pick<GridText, 'weekdayShort' | 'dayNumber' | 'dayLabel'>
  children?: ReactNode
}) {
  return (
    <View style={styles.header}>
      <View style={{ width: TIME_COLUMN }}>{children}</View>
      {days.map((d) => {
        const isToday = d === now.date
        return (
          <View
            key={d}
            style={styles.headerDay}
            accessible
            accessibilityRole="header"
            accessibilityLabel={text.dayLabel(d)}
          >
            <Text
              maxFontSizeMultiplier={1.3}
              style={[type.labelM, { color: isToday ? color.primary : color.onSurfaceVariant }]}
            >
              {text.weekdayShort(d)}
            </Text>
            <View style={[styles.dayNumber, isToday && styles.dayNumberToday]}>
              <Text
                maxFontSizeMultiplier={1.3}
                style={[
                  type.titleM,
                  isToday
                    ? { color: color.onPrimary, fontFamily: 'RobotoFlex-Bold' }
                    : { color: color.onSurface },
                ]}
              >
                {text.dayNumber(d)}
              </Text>
            </View>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row' },
  headerDay: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 6 },
  dayNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumberToday: { backgroundColor: color.primary },
  body: { marginTop: 8 },
  hour: { position: 'absolute', left: 0, right: 0, height: 0 },
  hourText: {
    ...type.labelS,
    color: color.onSurfaceVariant,
    position: 'absolute',
    left: 0,
    width: TIME_COLUMN,
    paddingRight: 6,
    textAlign: 'right',
    top: -8,
  },
  hourLine: {
    position: 'absolute',
    left: TIME_COLUMN,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: color.surfaceContainerHighest,
  },
  columns: { ...StyleSheet.absoluteFill, left: TIME_COLUMN, flexDirection: 'row' },
  column: { flex: 1, marginHorizontal: 2 },
  off: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 8,
    borderRadius: 12,
    backgroundColor: color.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offLabel: {
    transform: [{ rotate: '-90deg' }],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: 300,
    justifyContent: 'center',
  },
  offText: { color: color.onSurfaceVariant },
  // Under the classes (their z is 10), and its dot over them.
  nowLine: {
    position: 'absolute',
    left: -2,
    right: -2,
    zIndex: 5,
    height: 2,
    backgroundColor: color.live,
  },
  nowDot: {
    position: 'absolute',
    left: -8,
    zIndex: 20,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: color.live,
  },
})
