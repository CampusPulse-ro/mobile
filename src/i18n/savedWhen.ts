import { campusToday } from '@/timetable/dates'

import { useDateTimeFormat } from './format'

/** When something was saved on the phone: "14:32", or with its day when that isn't today. */
export function useSavedWhen() {
  const format = useDateTimeFormat()
  return (at: number) =>
    campusToday(new Date(at)) === campusToday(new Date()) ? format.time(at) : format.dateTime(at)
}
