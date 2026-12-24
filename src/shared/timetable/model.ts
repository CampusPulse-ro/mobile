// Copied from the web repo's src/timetable/model.ts at 1812eae by `bun run shared:sync`. Do not edit here:
// change it on the web, then sync (docs/design-system.md).
/**
 * What the timetable screens know about classes: each class with its minutes, where it stands
 * relative to now, the state of the day (what Today's card says), free time between classes, how
 * overlapping classes share a column, and each subject's look. Pure functions over the API's
 * occurrences (prototype D's `model.ts`, on real data).
 */
import type { ShapeName } from '../shapes'
import type { CalendarName, Occurrence, Semester } from '@/timetable/api'
import { addDays, daysFrom, hhmm, isWeekend, minutesOf } from './dates'

/** A class: the API's occurrence with its start and end in minutes from midnight. */
export interface Cls {
  o: Occurrence
  date: string
  start: number
  end: number
  /** Unique and stable, for URLs and lists: two classes can share a date and time. */
  key: string
}

export function toClass(o: Occurrence): Cls {
  const slot = (o.slotId ?? o.offeredSlotId ?? o.subjectId).slice(0, 8)
  return {
    o,
    date: o.date,
    start: minutesOf(o.startsAt),
    end: minutesOf(o.endsAt),
    key: `${o.date}_${o.startsAt.slice(0, 5)}_${slot}`,
  }
}

/** "08:00–10:00" */
export const timeRange = (c: Cls) => `${hhmm(c.start)}–${hhmm(c.end)}`

/** Classes in date and time order. */
export function toClasses(occurrences: Occurrence[]): Cls[] {
  return occurrences
    .map(toClass)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.end - b.end)
}

export function classesOn(classes: Cls[], date: string): Cls[] {
  return classes.filter((c) => c.date === date)
}

/** A subject's short name, or its name when the timetable gives none. */
/** UPT writes "Online" where a room would be. */
export const isOnline = (room: string) => /^on-?line\b/i.test(room.trim())

export const shortOf = (o: Pick<Occurrence, 'shortName' | 'subject'>) => o.shortName ?? o.subject

/** Course, or an "activity" (lab, seminar, project): the two treatments a calendar cell has. */
export type ClassKind = 'course' | 'lab' | 'seminar' | 'project' | 'other'

export function classKind(c: Cls): ClassKind {
  const kind = c.o.kinds[0]
  return kind === 'course' || kind === 'lab' || kind === 'seminar' || kind === 'project'
    ? kind
    : 'other'
}

export const KIND_ICON = {
  course: 'coPresent',
  lab: 'science',
  seminar: 'groups',
  project: 'engineering',
  other: 'school',
} as const

/* ── Now ────────────────────────────────────────────────────────────────────────────────── */

/** Campus wall-clock now: the date and the minutes from midnight. */
export interface Now {
  date: string
  minutes: number
}

export type Phase = 'past' | 'now' | 'future'

export function phaseOf(c: Cls, now: Now): Phase {
  if (c.date < now.date) return 'past'
  if (c.date > now.date) return 'future'
  if (c.end <= now.minutes) return 'past'
  if (c.start <= now.minutes) return 'now'
  return 'future'
}

/* ── The semester calendar ──────────────────────────────────────────────────────────────── */

/** The teaching week a date is in (1 to 14), or null outside them (a break, before, after). */
export function weekOf(semester: Semester | null | undefined, date: string): number | null {
  if (!semester) return null
  const week = semester.weeks.find((w) => w.startsOn <= date && daysFrom(w.startsOn, date) < 7)
  return week?.number ?? null
}

/** Why a date has no teaching: a non-teaching day (a public holiday) or a break. */
export type DayOff =
  | { kind: 'holiday'; name: CalendarName }
  | { kind: 'break'; name: CalendarName | null; resumesOn: string | null }

export function dayOffOf(semester: Semester | null | undefined, date: string): DayOff | null {
  if (!semester) return null
  const holiday = semester.nonTeachingDays.find((day) => day.date === date)
  if (holiday) return { kind: 'holiday', name: holiday.reason }
  const pause = semester.breaks.find((b) => b.from <= date && date <= b.to)
  if (pause) {
    const next = semester.weeks.find((week) => week.startsOn > pause.to)
    return { kind: 'break', name: pause.name, resumesOn: next?.startsOn ?? null }
  }
  return null
}

/** The semester's first and last teaching days (Monday of week 1 to Sunday of the last week). */
export function semesterSpan(semester: Semester): { from: string; to: string } | null {
  const first = semester.weeks[0]
  const last = semester.weeks.at(-1)
  return first && last ? { from: first.startsOn, to: addDays(last.startsOn, 6) } : null
}

/** Before the semester's first week or after its last: exams, or a holiday. The calendar doesn't say which. */
export function isOutside(semester: Semester | null | undefined, date: string): boolean {
  const span = semester ? semesterSpan(semester) : null
  return span !== null && (date < span.from || date > span.to)
}

/* ── The day's state: what Today's card says ────────────────────────────────────────────── */

/** Within this many minutes, the next class is "starting soon". */
export const SOON = 15

/** Public holidays between two dates (exclusive), so "next class" can say why it's far off. */
export interface HolidayOnTheWay {
  date: string
  name: CalendarName
}

export type DayState =
  /** In a class. `next`: the day's next other class, or one that is on at the same time. */
  | { kind: 'now'; cls: Cls; left: number; progress: number; next: Cls | null; after: Cls | null }
  /** The next class starts within 15 minutes; `then`: the one after it, or at the same time. */
  | { kind: 'soon'; cls: Cls; until: number; first: boolean; then: Cls | null }
  /** Before the day's first class, more than 15 minutes out. */
  | { kind: 'later'; cls: Cls; until: number; then: Cls | null }
  /** Between two classes, more than 15 minutes free. */
  | { kind: 'break'; cls: Cls; until: number; since: number }
  /** The day's classes are over. */
  | { kind: 'done'; count: number; next: Cls | null; holidays: HolidayOnTheWay[] }
  /** No classes today. */
  | {
      kind: 'off'
      /** `outside`: not in the semester's weeks (`isOutside`). */
      why: 'weekend' | 'holiday' | 'break' | 'outside' | 'none'
      dayOff: DayOff | null
      next: Cls | null
      holidays: HolidayOnTheWay[]
    }

/** The first class at or after `minutes` on `date`, or on a later day among `classes`. */
export function nextClassFrom(classes: Cls[], date: string, minutes: number): Cls | null {
  return classes.find((c) => c.date > date || (c.date === date && c.start >= minutes)) ?? null
}

function holidaysBetween(semester: Semester | null | undefined, from: string, to: string) {
  const out: HolidayOnTheWay[] = []
  for (let d = addDays(from, 1); d < to; d = addDays(d, 1)) {
    if (isWeekend(d)) continue
    const off = dayOffOf(semester, d)
    if (off?.kind === 'holiday') out.push({ date: d, name: off.name })
  }
  return out
}

/** `classes` must reach a few weeks past today, so the next class can be found. */
export function dayStateOf(
  classes: Cls[],
  semester: Semester | null | undefined,
  now: Now,
): DayState {
  const today = classesOn(classes, now.date)
  const t = now.minutes
  // Classes can overlap: what comes with `cls` is any other one of the day that isn't over.
  const other = (cls: Cls) => today.find((c) => c.key !== cls.key && c.end > t) ?? null
  const current = today.find((c) => c.start <= t && t < c.end)
  if (current) {
    const next = other(current)
    return {
      kind: 'now',
      cls: current,
      left: current.end - t,
      progress: (t - current.start) / (current.end - current.start),
      next,
      after: next ? null : nextClassFrom(classes, addDays(now.date, 1), 0),
    }
  }
  const upcoming = today.find((c) => c.start > t)
  if (upcoming) {
    const before = today.filter((c) => c.end <= t)
    const until = upcoming.start - t
    const then = other(upcoming)
    if (until <= SOON)
      return { kind: 'soon', cls: upcoming, until, first: before.length === 0, then }
    if (before.length === 0) return { kind: 'later', cls: upcoming, until, then }
    return { kind: 'break', cls: upcoming, until, since: Math.max(...before.map((c) => c.end)) }
  }
  const next = nextClassFrom(classes, addDays(now.date, 1), 0)
  const holidays = next ? holidaysBetween(semester, now.date, next.date) : []
  if (today.length) return { kind: 'done', count: today.length, next, holidays }
  const dayOff = dayOffOf(semester, now.date)
  return {
    kind: 'off',
    why: dayOff
      ? dayOff.kind
      : isOutside(semester, now.date)
        ? 'outside'
        : isWeekend(now.date)
          ? 'weekend'
          : 'none',
    dayOff,
    next,
    holidays,
  }
}

/** Each state has its own shape; a change of state morphs Today's badge. */
export const STATE_SHAPES: Record<DayState['kind'], ShapeName> = {
  soon: 'verySunny',
  later: 'cookie12',
  now: 'cookie9',
  break: 'cookie6',
  done: 'circle',
  off: 'clover4',
}

/** Gaps of 30 minutes or more between two of a day's classes. */
export function breaksOf(classes: Cls[]): { from: number; to: number; before: Cls }[] {
  const out: { from: number; to: number; before: Cls }[] = []
  let latestEnd = classes[0]?.end ?? 0
  for (let i = 1; i < classes.length; i++) {
    const gap = classes[i].start - latestEnd
    if (gap >= 30) out.push({ from: latestEnd, to: classes[i].start, before: classes[i] })
    latestEnd = Math.max(latestEnd, classes[i].end)
  }
  return out
}

/* ── The calendar grid ──────────────────────────────────────────────────────────────────── */

/**
 * The hours a week's grid shows: 08:00 to 20:00, widened to fit any class (the faculty teaches
 * until 22:00), in whole hours.
 */
export function gridHours(classes: Cls[]): { from: number; to: number } {
  let from = 8 * 60
  let to = 20 * 60
  for (const c of classes) {
    from = Math.min(from, Math.floor(c.start / 60) * 60)
    to = Math.max(to, Math.ceil(c.end / 60) * 60)
  }
  return { from, to }
}

/**
 * Overlapping classes share their day's column side by side: each gets a lane and the number of
 * lanes in its cluster (classes that overlap, directly or through another).
 */
export function lanesOf(classes: Cls[]): Map<string, { lane: number; lanes: number }> {
  const out = new Map<string, { lane: number; lanes: number }>()
  let cluster: Cls[] = []
  let clusterEnd = -1
  const close = () => {
    const laneEnds: number[] = []
    const lane = new Map<string, number>()
    for (const c of cluster) {
      let i = laneEnds.findIndex((end) => end <= c.start)
      if (i === -1) i = laneEnds.push(0) - 1
      laneEnds[i] = c.end
      lane.set(c.key, i)
    }
    for (const c of cluster) out.set(c.key, { lane: lane.get(c.key) ?? 0, lanes: laneEnds.length })
    cluster = []
  }
  for (const c of [...classes].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (cluster.length && c.start >= clusterEnd) close()
    cluster.push(c)
    clusterEnd = Math.max(clusterEnd, c.end)
  }
  if (cluster.length) close()
  return out
}

/* ── Subject identity: a colour and a shape, so colour is never the only cue ─────────────── */

export interface SubjectLook {
  /** The colour set, 1 to 8 (`--color-subject-<n>`, …). */
  tone: number
  shape: ShapeName
}

const TONES = [3, 1, 4, 6, 2, 7, 5, 8]
const SHAPES: ShapeName[] = [
  'cookie9',
  'clover4',
  'pentagon',
  'sunny',
  'cookie4',
  'flower',
  'gem',
  'cookie12',
]

/**
 * Each subject's look, from the student's subjects in name order, so a subject keeps it from week
 * to week. Past eight, the shapes shift by one per round, so no two subjects look the same.
 */
export function subjectLooks(names: string[]): Map<string, SubjectLook> {
  const sorted = [...new Set(names)].sort((a, b) => a.localeCompare(b))
  return new Map(
    sorted.map((name, i) => [
      name,
      {
        tone: TONES[i % TONES.length],
        shape: SHAPES[(i + Math.floor(i / SHAPES.length)) % SHAPES.length],
      },
    ]),
  )
}

/**
 * A look for something outside the timetable (a Campus Virtual course of another year, a faculty
 * page), the same every time for the same key: a colour and shape picked by a hash of it.
 */
export function stableLook(key: string): SubjectLook {
  let hash = 2166136261
  for (const char of key) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619) >>> 0
  return { tone: TONES[hash % TONES.length], shape: SHAPES[(hash >>> 3) % SHAPES.length] }
}
