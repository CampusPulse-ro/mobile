import { useDateTimeFormat } from '@/i18n/format'
import { campusNoon } from '@/timetable/dates'
import { timeRange, type Cls } from '@/shared/timetable/model'

import type { GridText } from '@/timetable/week/Grid'

const KIND: Record<string, string> = {
  course: 'Course',
  lab: 'Lab',
  seminar: 'Seminar',
  project: 'Project',
}

export function useGridText(): GridText {
  const f = useDateTimeFormat()
  return {
    weekdayShort: (d) => f.weekdayShort(campusNoon(d)),
    dayNumber: (d) => String(Number(d.slice(8))),
    kindShort: (c: Cls) => KIND[c.o.kinds[0] ?? 'course'] ?? 'Class',
    noRoom: 'No room',
    dayOffName: () => null,
    cellLabel: (c: Cls) =>
      `${c.o.subject}, ${KIND[c.o.kinds[0] ?? 'course']}, ${f.weekday(campusNoon(c.date))} ${timeRange(c)}, room ${c.o.room ?? 'none'}`,
  }
}
