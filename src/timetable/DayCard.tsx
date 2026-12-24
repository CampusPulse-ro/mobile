import { useRef, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { Icon, type IconName } from '@/components/Icon'
import { LiveDot } from '@/components/LiveDot'
import { usePress } from '@/components/press'
import { ShapeBadge } from '@/components/Shape'
import { Text } from '@/components/Text'
import { WavyProgress } from '@/components/WavyProgress'
import { hhmm } from '@/shared/timetable/dates'
import {
  shortOf,
  STATE_SHAPES,
  timeRange,
  type Cls,
  type DayState,
  type HolidayOnTheWay,
  type Now,
} from '@/shared/timetable/model'
import { color, radius, type } from '@/theme'

import { isOnline, useTimetableText } from './hooks'
import { openDirections, useLocationText } from './location'
import { NumberRoll } from './NumberRoll'

type Look = 'live' | 'calm' | 'rest'

/** Every state sits in the same quiet card; only the badge changes colour. */
const LOOKS: Record<Look, { badge: string; onBadge: string }> = {
  live: { badge: color.liveQuiet, onBadge: color.onLiveQuiet },
  calm: { badge: color.primaryContainer, onBadge: color.onPrimaryContainer },
  rest: { badge: color.secondaryContainer, onBadge: color.onSecondaryContainer },
}

const lookOf = (s: DayState): Look =>
  s.kind === 'now' || s.kind === 'soon'
    ? 'live'
    : s.kind === 'later' || s.kind === 'break'
      ? 'calm'
      : 'rest'

type Unit = 'min' | 'minLeft' | 'minFree'

/**
 * Today's card (the web's `DayCard`), like a home-screen widget: what the day is doing right now.
 * Its badge is a shape per state (starting soon, in class, free, done, day off) that morphs when
 * the state changes, with the minutes rolling inside it. The whole card opens the class it's about.
 * TalkBack reads it as one element; a polite live region says only a change of state.
 */
export function DayCard({
  state,
  now,
  onOpen,
}: {
  state: DayState
  now: Now
  onOpen: (c: Cls, view: View | null) => void
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const place = useLocationText()
  const look = LOOKS[lookOf(state)]
  const target: Cls | null = state.kind === 'done' || state.kind === 'off' ? state.next : state.cls
  const ref = useRef<View>(null)
  const press = usePress()

  const amount = (minutes: number, unit: Unit) => {
    if (minutes < 100)
      return { big: minutes, unit: t(`today.card.units.${unit}`, { count: minutes }) }
    const rest = minutes % 60
    return {
      big: Math.floor(minutes / 60),
      hours: true,
      unit: rest
        ? t(`today.card.units.${unit}Hours`, { minutes: rest })
        : unit === 'min'
          ? null
          : t(`today.card.units.${unit}HoursOnly`),
    }
  }
  const number = (minutes: number, unit: Unit) => {
    const value = amount(minutes, unit)
    return (
      <View style={styles.number}>
        <View style={styles.bigLine}>
          <NumberRoll value={value.big} style={{ ...styles.big, color: look.onBadge }} />
          {value.hours ? (
            <Text style={[styles.big, { color: look.onBadge }]} maxFontSizeMultiplier={1}>
              {` ${t('today.card.units.hour')}`}
            </Text>
          ) : null}
        </View>
        {value.unit ? (
          <Text style={[styles.unit, { color: look.onBadge }]} maxFontSizeMultiplier={1}>
            {value.unit}
          </Text>
        ) : null}
      </View>
    )
  }
  const glyph = (name: IconName) => <Icon name={name} size={40} color={look.onBadge} />

  const roomBlock = (c: Cls) => {
    const where = place(c.o.roomLocation)
    const building = c.o.roomLocation?.building
    return (
      <>
        <Text style={styles.room} maxFontSizeMultiplier={1.5}>
          {c.o.room ?? t('timetable.noRoom')}
        </Text>
        {where && building ? (
          <View style={styles.where}>
            <Text style={[type.bodyM, styles.muted]}>{where}</Text>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t('location.directionsTo', { name: building.shortName })}
              onPress={() => void openDirections(building)}
              hitSlop={12}
              style={styles.directions}
            >
              <Icon name="directions" size={16} color={color.primary} />
              <Text style={[type.labelL, styles.link]}>{t('location.directions')}</Text>
            </Pressable>
          </View>
        ) : null}
        <Text style={[type.titleL, styles.ink, styles.subject]}>{c.o.subject}</Text>
        <Text style={[type.bodyL, styles.muted]}>
          {c.o.teacher
            ? t('today.card.kindTimeTeacher', {
                kind: text.kinds(c.o.kinds),
                time: timeRange(c),
                teacher: c.o.teacher,
              })
            : t('today.card.kindTime', { kind: text.kinds(c.o.kinds), time: timeRange(c) })}
        </Text>
      </>
    )
  }

  /** "Then 16:00 VVHS in B515", "Next: tomorrow 08:00 DD in A204" */
  const nextLine = (c: Cls | null, lead: string) => {
    if (!c) return null
    const when = c.date === now.date ? '' : `${text.relativeDay(c.date, now.date)} `
    return (
      <Trans
        t={t}
        i18nKey={
          c.o.room && isOnline(c.o.room) ? 'today.card.nextLineOnline' : 'today.card.nextLine'
        }
        values={{ lead, when, time: hhmm(c.start), short: shortOf(c.o), room: c.o.room ?? '—' }}
        components={{ b: <Text style={styles.bold} /> }}
      />
    )
  }

  const nextDay = (next: Cls | null) => {
    if (!next)
      return (
        <Text style={[type.titleL, styles.ink, styles.mt3]}>{t('today.card.nothingAhead')}</Text>
      )
    return (
      <>
        <Text style={[type.bodyL, styles.muted, styles.mt3]}>{t('today.card.nextClass')}</Text>
        <Text style={styles.nextWhen} maxFontSizeMultiplier={1.5}>
          {capitalise(`${text.relativeDay(next.date, now.date)} ${hhmm(next.start)}`)}
        </Text>
        <Text style={[type.titleL, styles.ink, styles.mt2]}>
          {shortOf(next.o) + text.place(next.o.room)}
        </Text>
        <Text style={[type.bodyL, styles.muted]}>
          {t('today.card.subjectUntil', {
            subject: next.o.subject,
            kind: text.kinds(next.o.kinds).toLowerCase(),
            time: hhmm(next.end),
          })}
        </Text>
      </>
    )
  }

  const holidayNote = (holidays: HolidayOnTheWay[]) =>
    holidays.length === 0 ? null : (
      <View style={styles.holiday}>
        <Icon name="celebration" size={20} color={color.onSurface} />
        <Text style={[type.bodyL, styles.ink, styles.flex]}>
          {holidays
            .map((h) =>
              t('today.card.holidayIs', {
                day: text.weekday(h.date),
                name: text.calendarName(h.name),
              }),
            )
            .join(' · ')}
        </Text>
      </View>
    )

  let eyebrow: string
  let line: string
  let badge: ReactNode
  let announce: string
  let main: ReactNode = null
  let footer: ReactNode = null
  let note: ReactNode = null

  switch (state.kind) {
    case 'soon':
    case 'later': {
      const c = state.cls
      eyebrow =
        state.kind === 'soon'
          ? state.until <= 5
            ? t('today.card.startingNow')
            : t('today.card.nextClass')
          : t('today.card.firstToday')
      line = t('today.card.startsAt', { time: hhmm(c.start) })
      badge = number(state.until, 'min')
      announce = t('today.card.announceAt', {
        short: shortOf(c.o),
        place: text.place(c.o.room),
        time: hhmm(c.start),
      })
      main = roomBlock(c)
      const { then } = state
      const only = state.kind === 'later' || state.first
      footer = then
        ? nextLine(then, t(then.start === c.start ? 'today.card.sameTime' : 'today.card.then'))
        : only
          ? t('today.card.onlyToday')
          : t('today.card.lastToday')
      break
    }
    case 'now': {
      const c = state.cls
      eyebrow = t('today.card.inClass')
      line = t('today.card.until', { time: hhmm(c.end) })
      badge = number(state.left, 'minLeft')
      announce = t('today.card.announceUntil', {
        short: shortOf(c.o),
        place: text.place(c.o.room),
        time: hhmm(c.end),
      })
      main = (
        <>
          {roomBlock(c)}
          <View style={styles.mt4}>
            <WavyProgress
              value={state.progress}
              label={t('today.card.progress')}
              valueText={t('today.card.leftSpoken', { left: text.duration(state.left) })}
              tint={color.live}
              track={color.surfaceContainerHighest}
            />
          </View>
        </>
      )
      footer = state.next
        ? nextLine(
            state.next,
            state.next.start <= now.minutes
              ? t('today.card.sameTime')
              : state.next.start === c.end
                ? t('today.card.straightAfter')
                : t('today.card.next'),
          )
        : state.after
          ? nextLine(state.after, t('today.card.lastThenNext'))
          : t('today.card.lastToday')
      break
    }
    case 'break': {
      const c = state.cls
      eyebrow = t('today.card.free')
      line = t('today.card.until', { time: hhmm(c.start) })
      badge = number(state.until, 'minFree')
      announce = t('today.card.announceAt', {
        short: shortOf(c.o),
        place: text.place(c.o.room),
        time: hhmm(c.start),
      })
      main = (
        <>
          <Text style={[type.bodyL, styles.muted, styles.mt3]}>{t('today.card.nextClass')}</Text>
          {roomBlock(c)}
        </>
      )
      break
    }
    case 'done': {
      eyebrow = t('today.card.done')
      line = t('today.card.allOver', { count: state.count })
      badge = glyph('taskAlt')
      announce = state.next
        ? t('today.card.announceNext', {
            when: text.relativeDay(state.next.date, now.date),
            time: hhmm(state.next.start),
          })
        : ''
      main = nextDay(state.next)
      note = holidayNote(state.holidays)
      break
    }
    case 'off': {
      const name = state.dayOff?.name ? text.calendarName(state.dayOff.name) : null
      eyebrow =
        state.why === 'holiday' || state.why === 'break'
          ? (name ?? t('timetable.break'))
          : state.why === 'weekend'
            ? t('today.card.weekend')
            : t('today.card.noClassesToday')
      line =
        state.why === 'holiday'
          ? t('today.card.holidayLine')
          : state.why === 'break' && state.dayOff?.kind === 'break' && state.dayOff.resumesOn
            ? t('today.card.breakLine', { day: text.longDate(state.dayOff.resumesOn) })
            : state.why === 'outside'
              ? t('today.noExamDates')
              : t('today.card.isFree', { day: text.weekday(now.date) })
      badge = glyph(
        state.why === 'holiday'
          ? 'celebration'
          : state.why === 'weekend' || state.why === 'break'
            ? 'weekend'
            : state.why === 'outside'
              ? 'event'
              : 'eventAvailable',
      )
      announce = state.next
        ? t('today.card.announceNext', {
            when: text.relativeDay(state.next.date, now.date),
            time: hhmm(state.next.start),
          })
        : ''
      main = nextDay(state.next)
      note = holidayNote(state.holidays)
      break
    }
  }

  const live = lookOf(state) === 'live'
  const spoken = [eyebrow, line, announce].filter(Boolean).join(', ')
  return (
    <Pressable
      accessibilityRole={target ? 'button' : undefined}
      accessibilityLabel={spoken}
      accessibilityHint={target ? t('today.card.opensClass') : undefined}
      disabled={!target}
      onPress={() => target && onOpen(target, ref.current)}
      {...press.handlers}
    >
      <View ref={ref} collapsable={false} style={styles.card}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.layer, press.layer]} />
        <View style={styles.top}>
          <View style={styles.flex}>
            <View style={styles.eyebrow}>
              {live ? <LiveDot /> : null}
              <Text
                style={[type.titleM, styles.bold, { color: live ? color.live : color.onSurface }]}
              >
                {eyebrow}
              </Text>
            </View>
            <Text style={[type.bodyM, styles.muted]}>{line}</Text>
          </View>
          <ShapeBadge shape={STATE_SHAPES[state.kind]} size={100} fill={look.badge}>
            {badge}
          </ShapeBadge>
        </View>
        {main}
        {footer ? <Text style={[type.bodyL, styles.ink, styles.mt4]}>{footer}</Text> : null}
        {note ? <View style={styles.mt4}>{note}</View> : null}
        {/* Says a change of state once (a class started, the break began), never the minutes. */}
        <Text accessibilityLiveRegion="polite" style={styles.hidden}>
          {eyebrow}
        </Text>
      </View>
    </Pressable>
  )
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.xlInc,
    backgroundColor: color.surfaceContainerHigh,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 20,
    overflow: 'hidden',
  },
  layer: { backgroundColor: color.onSurface },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  flex: { flex: 1 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  number: { alignItems: 'center' },
  bigLine: { flexDirection: 'row' },
  big: { fontFamily: 'RobotoFlexNarrow-SemiBold', fontSize: 36, lineHeight: 38 },
  unit: { fontFamily: 'RobotoFlexNarrow-Medium', fontSize: 12, lineHeight: 16, marginTop: 2 },
  room: {
    fontFamily: 'RobotoFlexNarrow-SemiBold',
    fontSize: 44,
    lineHeight: 46,
    letterSpacing: -0.5,
    color: color.onSurface,
    marginTop: 12,
    includeFontPadding: false,
  },
  where: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    marginTop: 4,
  },
  directions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  link: { color: color.primary },
  subject: { marginTop: 12 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  bold: { fontFamily: 'RobotoFlex-SemiBold' },
  nextWhen: {
    fontFamily: 'RobotoFlexNarrow-SemiBold',
    fontSize: 40,
    lineHeight: 44,
    color: color.onSurface,
    marginTop: 4,
  },
  holiday: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  mt2: { marginTop: 8 },
  mt3: { marginTop: 12 },
  mt4: { marginTop: 16 },
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
})
