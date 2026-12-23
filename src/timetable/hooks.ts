/**
 * The timetable's words, "now" and subject looks for the D screens (the web's `hooks.ts`).
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { isLanguage } from '@/i18n'
import { useDateTimeFormat } from '@/i18n/format'
import { daysFrom, hhmm, minutesOf } from '@/shared/timetable/dates'
import { phaseOf, shortOf, subjectLooks, type Cls, type Now } from '@/shared/timetable/model'

import {
  useGroupChoices,
  useMySubjects,
  useSettings,
  type ActivityKind,
  type CalendarName,
} from './api'
import { campusClock, campusNoon, campusToday } from './dates'

export function campusNow(at: Date = new Date()): Now {
  return { date: campusToday(at), minutes: minutesOf(campusClock(at)) }
}

/**
 * Campus wall-clock now, moved on at every minute boundary, so countdowns, "now" and "finished"
 * change by themselves while a screen is open.
 */
export function useCampusNow(): Now {
  return useCampusClock().now
}

/** Campus now and the instant it was read (epoch ms), both moved on each minute. */
export function useCampusClock(): { now: Now; at: number } {
  const [clock, setClock] = useState(() => {
    const at = Date.now()
    return { now: campusNow(new Date(at)), at }
  })
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const at = Date.now()
      setClock({ now: campusNow(new Date(at)), at })
      timer = setTimeout(tick, 60_000 - (at % 60_000) + 50)
    }
    timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    return () => clearTimeout(timer)
  }, [])
  return clock
}

/**
 * Each subject's colour and shape, from the subjects the student takes in their group (fixed ones
 * and their own choices), so a subject keeps its look every week; until those have loaded, from
 * the classes on screen.
 */
export function useSubjectLooks(classes: Cls[]) {
  const settings = useSettings()
  const group = settings.data?.studyGroup?.id ?? ''
  const choices = useGroupChoices(group)
  const mine = useMySubjects()
  return useMemo(() => {
    if (choices.data && mine.data) {
      const chosen = new Set(mine.data.map((subject) => subject.subjectId))
      const names = choices.data
        .filter((subject) => subject.choice === 'fixed' || chosen.has(subject.id))
        .map((subject) => subject.shortName ?? subject.name)
      return subjectLooks([...names, ...classes.map((c) => shortOf(c.o))])
    }
    return subjectLooks(classes.map((c) => shortOf(c.o)))
  }, [choices.data, mine.data, classes])
}

/** The timetable's words and dates in the UI language. */
/** UPT writes "Online" where a room would be. */
export const isOnline = (room: string) => /^on-?line\b/i.test(room.trim())

export function useTimetableText() {
  const { t, i18n } = useTranslation()
  const format = useDateTimeFormat()
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : 'en'
  const custom = (date: string, options: Intl.DateTimeFormatOptions) =>
    format.custom(campusNoon(date), options)
  const weekday = (date: string) => capitalise(custom(date, { weekday: 'long' }))
  const shortDate = (date: string) =>
    custom(date, { weekday: 'short', day: 'numeric', month: 'short' })
  return {
    /** "Tuesday 8 December" */
    longDate: (date: string) =>
      capitalise(custom(date, { weekday: 'long', day: 'numeric', month: 'long' })),
    /** "Tue 8 Dec" */
    shortDate,
    /** "Tuesday" */
    weekday,
    /** "Tue" */
    weekdayShort: (date: string) => capitalise(custom(date, { weekday: 'short' })),
    /** "8 December" */
    dayMonth: (date: string) => custom(date, { day: 'numeric', month: 'long' }),
    /** "7–11 December" */
    dateRange: (from: string, to: string) => {
      const a = custom(from, { day: 'numeric', month: 'long' })
      const b = custom(to, { day: 'numeric', month: 'long' })
      const sameMonth = from.slice(0, 7) === to.slice(0, 7)
      return sameMonth ? `${Number(from.slice(8))}–${b}` : `${a} – ${b}`
    },
    /** "today", "tomorrow", "Thursday" (within the coming week), else "Tue 15 Dec". */
    relativeDay: (date: string, today: string) => {
      const days = daysFrom(today, date)
      if (days === 0) return t('time.today')
      if (days === 1) return t('time.tomorrow')
      if (days > 1 && days < 7) return weekday(date)
      return shortDate(date)
    },
    /** "12 min", "1 h 20 min", "2 h" */
    duration: (minutes: number) => {
      if (minutes < 60) return t('time.minutes', { count: minutes })
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      return rest
        ? t('time.hoursMinutes', { hours, minutes: rest })
        : t('time.hours', { count: hours })
    },
    /** "Lab / Project" */
    kinds: (kinds: ActivityKind[]) => kinds.map((kind) => t(`classKind.${kind}`)).join(' / '),
    /** "Lab" in a cell */
    kindShort: (kind: ActivityKind | undefined) => t(`classKindShort.${kind ?? 'course'}`),
    calendarName: (name: CalendarName) => name[language],
    /** Where a class is, after its kind or subject: " in A204", ", online", nothing without a room. */
    place: (room: string | null) =>
      !room
        ? ''
        : isOnline(room)
          ? t('timetable.place.online')
          : t('timetable.place.in', { room }),
  }
}

/** A class's whole TalkBack sentence: subject, kind, (day,) times, room, now or finished. */
export function useClassLabel() {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (c: Cls, now: Now, withDay = false) =>
    [
      c.o.subject,
      text.kinds(c.o.kinds),
      withDay ? text.longDate(c.date) : null,
      t('timetable.fromTo', { from: hhmm(c.start), to: hhmm(c.end) }),
      !c.o.room
        ? null
        : isOnline(c.o.room)
          ? t('timetable.online')
          : t('timetable.inRoom', { room: c.o.room }),
      phaseOf(c, now) === 'now'
        ? t('timetable.now')
        : phaseOf(c, now) === 'past'
          ? t('timetable.finished')
          : null,
    ]
      .filter(Boolean)
      .join(', ')
}

/** Romanian writes weekdays and months in lower case; as a title they start with a capital. */
function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
