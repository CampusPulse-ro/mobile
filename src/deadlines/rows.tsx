import { useIsFocused, useRouter } from 'expo-router'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable'
import Animated from 'react-native-reanimated'

import { useCourseLook } from '@/activity/course'
import { useKindLabel } from '@/activity/parts'
import { Icon } from '@/components/Icon'
import { openLink } from '@/components/openLink'
import { usePress } from '@/components/press'
import { SubjectAvatar } from '@/components/Shape'
import { Text } from '@/components/Text'
import { haptic } from '@/design/haptics'
import { flights, measure, useFlightHole } from '@/flight/store'
import { useFlightOrigin } from '@/flight/useFlightOrigin'
import { useDueLabel, useRelativeDue } from '@/i18n/due'
import { color, radius, space, type } from '@/theme'

import type { DueItem } from './items'

type CvItem = Extract<DueItem, { source: 'cv' }>
type OwnItem = Extract<DueItem, { source: 'own' }>

/**
 * How long is left (or how late it is), and the day and time: under the name, on one line. Beside
 * the name they took half of the row, and the name was cut off.
 */
function Due({
  dueAt,
  now,
  late,
  top,
  dated,
}: {
  dueAt: number
  now: number
  late: boolean
  /** Replaces the relative time (Closed); null leaves only the date (done). */
  top?: string | null
  /** Always the date, never a bare weekday. */
  dated?: boolean
}) {
  const relative = useRelativeDue()
  const label = useDueLabel()
  const first = top === undefined ? relative(dueAt, now) : top
  return (
    <View style={styles.due}>
      {first !== null ? (
        <Text
          style={[type.labelL, styles.strong, { color: late ? color.error : color.onSurface }]}
          maxFontSizeMultiplier={1.5}
        >
          {first}
        </Text>
      ) : null}
      <Text style={[type.bodyS, styles.muted, styles.tabular]} maxFontSizeMultiplier={1.5}>
        {label(dueAt, now, dated)}
      </Text>
    </View>
  )
}

/**
 * A Campus Virtual deadline in a list (D's `DueRow`, the web's `CvDeadlineRow`): the course's
 * shape, the activity's name, its kind and course, how long is left. It opens the activity screen
 * with a flight from the row (its place stays empty while the screen is open); a deadline with no
 * activity (a course or calendar event) opens on Campus Virtual.
 */
export function CvDueRow({ item, now }: { item: CvItem; now: number }) {
  const { t } = useTranslation()
  const router = useRouter()
  const kind = useKindLabel()
  const relative = useRelativeDue()
  const label = useDueLabel()
  const look = useCourseLook(item.deadline.course)
  const press = usePress()
  const ref = useRef<View>(null)
  const whenBack = useFlightOrigin()
  const cmid = item.deadline.cmid
  const key = `activity-${cmid ?? 0}`
  const hole = useFlightHole(key)
  // Today's and Deadlines' rows can show the same activity (both tabs stay mounted): the one in
  // the tab shown last is where a close lands (a screen pushed on top keeps it).
  const focused = useIsFocused()
  useEffect(() => {
    if (cmid !== null && focused && ref.current) flights.register(key, ref.current)
  }, [cmid, focused, key])
  useEffect(() => {
    const view = ref.current
    return () => {
      if (view && flights.view(key) === view) flights.register(key, null)
    }
  }, [key])
  const late = item.dueAt < now && !item.closed && !item.ended
  const kindText = kind(item.deadline.module)
  const supporting = look ? t('cvRow.kindCourse', { kind: kindText, course: look.short }) : kindText

  const open = async () => {
    if (cmid === null) {
      if (item.deadline.url) openLink(item.deadline.url)
      return
    }
    const push = (flown: boolean) =>
      router.push({
        pathname: '/activity/[cmid]',
        params: { cmid: String(cmid), ...(flown ? { flown: '1' } : {}) },
      })
    const rect = await measure(ref.current)
    if (!rect) {
      push(false)
      return
    }
    flights.open({
      origin: { key, rect, radius: radius.xs, fill: color.surfaceContainer, whenBack },
      toFill: color.surface,
      onHandOver: () => push(true),
    })
  }

  return (
    <Pressable
      accessibilityRole={cmid === null ? 'link' : 'button'}
      accessibilityLabel={[
        item.title,
        item.deadline.course?.fullName ?? look?.short,
        kindText,
        item.closed
          ? t('cvRow.closed')
          : item.ended
            ? null
            : late
              ? `${t('cvRow.overdue')}, ${relative(item.dueAt, now)}`
              : relative(item.dueAt, now),
        item.extended ? t('activity.extension') : null,
        label(item.dueAt, now, item.ended),
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={() => void open()}
      {...press.handlers}
    >
      <View ref={ref} collapsable={false} style={[styles.row, hole && styles.hole]}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: color.onSurface }, press.layer]}
        />
        {look ? (
          <SubjectAvatar short={look.short} tone={look.tone} shape={look.shape} size={40} />
        ) : (
          <View style={styles.lead}>
            <Icon name="event" color={color.onSurfaceVariant} />
          </View>
        )}
        <View style={styles.body}>
          <Text style={[type.bodyL, styles.ink]}>{item.title}</Text>
          <Text style={[type.bodyM, styles.muted]} numberOfLines={1}>
            {supporting}
          </Text>
          <Due
            dueAt={item.dueAt}
            now={now}
            late={late}
            top={item.closed ? t('cvRow.closed') : item.ended ? null : undefined}
            dated={item.ended}
          />
        </View>
      </View>
    </Pressable>
  )
}

/**
 * One of the student's own deadlines: a checkbox that ticks it off (`onToggle`), its title and
 * course, how long is left; the rest of the row opens it (the sheet). With `onToggle`, a swipe to
 * the right ticks it off too (Gmail-style: the row slides away), and TalkBack has "Mark as done".
 * Done ones are quieter and crossed out.
 */
export function OwnDueRow({
  item,
  now,
  onOpen,
  onToggle,
}: {
  item: OwnItem
  now: number
  onOpen: () => void
  onToggle?: (done: boolean) => void
}) {
  const { t } = useTranslation()
  const relative = useRelativeDue()
  const label = useDueLabel()
  const press = usePress()
  const { deadline } = item
  const late = !item.done && item.dueAt < now
  const supporting = [deadline.course, deadline.notes?.split('\n')[0]].filter(Boolean).join(' · ')

  const row = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        item.title,
        supporting,
        item.done
          ? t('deadlines.doneTag')
          : late
            ? `${t('cvRow.overdue')}, ${relative(item.dueAt, now)}`
            : relative(item.dueAt, now),
        label(item.dueAt, now),
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={t('deadlines.openHint')}
      accessibilityActions={
        onToggle
          ? [
              {
                name: 'toggle',
                label: item.done ? t('deadlines.markNotDone') : t('deadlines.markDone'),
              },
            ]
          : undefined
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'toggle') onToggle?.(!item.done)
      }}
      onPress={onOpen}
      {...press.handlers}
    >
      <View style={[styles.row, item.done && styles.past]}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: color.onSurface }, press.layer]}
        />
        {onToggle ? (
          <Checkbox
            checked={item.done}
            label={t('deadlines.doneCheckbox')}
            onChange={(done) => onToggle(done)}
          />
        ) : (
          <View style={styles.lead}>
            <Icon name="checklist" size={20} color={color.onSurfaceVariant} />
          </View>
        )}
        <View style={styles.body}>
          <Text style={[type.bodyL, item.done ? styles.doneTitle : styles.ink]}>{item.title}</Text>
          {supporting ? (
            <Text style={[type.bodyM, styles.muted]} numberOfLines={1}>
              {supporting}
            </Text>
          ) : null}
          <Due dueAt={item.dueAt} now={now} late={late} top={item.done ? null : undefined} />
        </View>
      </View>
    </Pressable>
  )

  if (!onToggle || item.done) return row
  return (
    <ReanimatedSwipeable
      friction={1}
      leftThreshold={96}
      overshootLeft={false}
      renderLeftActions={() => (
        <View style={styles.swipeDone}>
          <Icon name="check" color={color.onSuccessContainer} />
          <Text style={[type.labelL, { color: color.onSuccessContainer }]}>
            {t('deadlines.markDone')}
          </Text>
        </View>
      )}
      onSwipeableOpen={() => {
        haptic('success')
        onToggle(true)
      }}
    >
      {row}
    </ReanimatedSwipeable>
  )
}

/** M3's checkbox on its own 40 dp target: its own TalkBack element ("Done, checkbox"). */
function Checkbox({
  checked,
  label,
  onChange,
}: {
  checked: boolean
  label: string
  onChange: (checked: boolean) => void
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      hitSlop={4}
      onPress={() => {
        haptic(checked ? 'toggleOff' : 'toggleOn')
        onChange(!checked)
      }}
      style={styles.checkTarget}
    >
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked ? <Icon name="check" size={16} color={color.onPrimary} /> : null}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    minHeight: 72,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: color.surfaceContainer,
    overflow: 'hidden',
  },
  past: { backgroundColor: color.surfaceContainerLow },
  hole: { opacity: 0 },
  lead: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceContainerHighest,
  },
  body: { flex: 1, minWidth: 0, gap: 2 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  doneTitle: { color: color.onSurfaceVariant, textDecorationLine: 'line-through' },
  strong: { fontFamily: 'RobotoFlex-Bold', fontVariant: ['tabular-nums'] },
  tabular: { fontVariant: ['tabular-nums'] },
  due: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: space.sm },
  checkTarget: {
    width: 40,
    height: 40,
    marginLeft: -space.sm,
    marginRight: -space.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: {
    width: 18,
    height: 18,
    borderRadius: 2,
    borderWidth: 2,
    borderColor: color.onSurfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  swipeDone: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xl,
    backgroundColor: color.successContainer,
    width: '100%',
  },
})
