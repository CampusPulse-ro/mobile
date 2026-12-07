/**
 * A made-up but realistic UPT week (the subjects of web's screenshots), repeated every week, so the
 * spikes run without an account or the API. Never shipped.
 */
import type { Occurrence, Semester } from '@/timetable/api'
import { campusClock, campusToday } from '@/timetable/dates'
import { addDays, minutesOf, mondayOf } from '@/shared/timetable/dates'
import { subjectLooks, toClasses, type Cls, type Now } from '@/shared/timetable/model'

type Row = [
  day: number,
  start: string,
  end: string,
  short: string,
  subject: string,
  kind: Occurrence['kinds'][number],
  room: string,
]

const WEEK: Row[] = [
  [1, '08:00', '10:00', 'DD', 'Digital design', 'course', 'A204'],
  [1, '10:00', '12:00', 'WAD', 'Web application development', 'lab', 'B528B'],
  [1, '12:00', '14:00', 'MER', 'Measurements', 'lab', 'B419'],
  [1, '12:00', '14:00', 'WAD', 'Web application development', 'seminar', 'B528B'],
  [1, '14:00', '16:00', 'SSV', 'Software verification and validation', 'lab', 'B528A'],
  [2, '08:00', '10:00', 'CAD', 'Computer-aided design', 'course', 'A204'],
  [2, '12:00', '16:00', 'MSA', 'Mobile systems and applications', 'course', '303CP'],
  [3, '12:00', '14:00', 'CAD', 'Computer-aided design', 'lab', 'P17'],
  [0, '16:00', '18:00', 'VVHS', 'Verification and validation of hardware systems', 'lab', 'B515'],
  [4, '08:00', '10:00', 'MER', 'Measurements', 'course', 'OROLOGERIE'],
  [
    4,
    '10:00',
    '12:00',
    'VVHS',
    'Verification and validation of hardware systems',
    'course',
    '304CP',
  ],
  [4, '14:00', '16:00', 'DD', 'Digital design', 'lab', 'B623'],
  [4, '16:00', '18:00', 'MM', 'Microcontroller modelling', 'project', 'MPT-M2'],
  [0, '10:00', '12:00', 'SSV', 'Software verification and validation', 'course', 'A101'],
  [2, '16:00', '18:00', 'MSA', 'Mobile systems and applications', 'lab', 'B418'],
]

const ids = new Map<string, string>()
const uuid = (key: string) => {
  let id = ids.get(key)
  if (!id) {
    const n = (ids.size + 1).toString(16).padStart(8, '0')
    id = `${n}-0000-4000-8000-000000000000`
    ids.set(key, id)
  }
  return id
}

export function weekOccurrences(monday: string, week: number): Occurrence[] {
  return WEEK.map(([day, start, end, short, subject, kind, room]) => ({
    date: addDays(monday, day),
    week,
    startsAt: `${start}:00`,
    endsAt: `${end}:00`,
    subjectId: uuid(short),
    subject,
    shortName: short,
    campusVirtualUrl: null,
    kinds: [kind],
    room,
    roomLocation: null,
    teacher: null,
    note: null,
    optional: short === 'MM',
    slotId: uuid(`${short}-${day}-${start}`),
    offeredSlotId: null,
  }))
}

export function campusNow(): Now {
  const instant = new Date()
  return { date: campusToday(instant), minutes: minutesOf(campusClock(instant)) }
}

/** Classes for the weeks from `from` to `to` (week offsets from this week). */
export function classesAround(today: string, from: number, to: number): Cls[] {
  const monday = mondayOf(today)
  const out: Occurrence[] = []
  for (let w = from; w <= to; w++) out.push(...weekOccurrences(addDays(monday, w * 7), 11 + w))
  return toClasses(out)
}

export const looks = subjectLooks(WEEK.map((r) => r[3]))

export const semester: Semester | null = null
