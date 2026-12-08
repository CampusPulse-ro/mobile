// Copied from the web repo's src/timetable/dates.ts at 597b964 by `bun run shared:sync`. Do not edit here:
// change it on the web, then sync (docs/design-system.md).
/**
 * Calendar dates as the API sends them: `YYYY-MM-DD` campus (Timișoara) dates and `HH:mm:ss`
 * campus wall-clock times. Day arithmetic works on the strings in UTC, so the device's own time
 * zone never moves a class to another day; "now" on campus comes from `campusDate` / `campusTime`
 * in `src/i18n/format.ts`.
 */

const DAY_MS = 86_400_000

function utcOf(date: string): number {
  return Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10))
}

/** `YYYY-MM-DD` ± days. */
export function addDays(date: string, days: number): string {
  return new Date(utcOf(date) + days * DAY_MS).toISOString().slice(0, 10)
}

/** Whole days from `from` to `to`. */
export function daysFrom(from: string, to: string): number {
  return Math.round((utcOf(to) - utcOf(from)) / DAY_MS)
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(date: string): number {
  return (new Date(utcOf(date)).getUTCDay() + 6) % 7
}

export function isWeekend(date: string): boolean {
  return weekdayIndex(date) >= 5
}

/** The Monday of a date's week (weeks run Monday to Sunday). */
export function mondayOf(date: string): string {
  return addDays(date, -weekdayIndex(date))
}

/** `HH:mm:ss` or `HH:mm` → minutes from midnight. */
export function minutesOf(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}

/** Minutes from midnight → `HH:mm`. */
export function hhmm(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** The next (or previous) weekday, skipping Saturday and Sunday. */
export function stepWeekday(date: string, direction: 1 | -1): string {
  let next = addDays(date, direction)
  while (isWeekend(next)) next = addDays(next, direction)
  return next
}

/**
 * Timetable requests are for 4-week blocks on a fixed grid of Mondays, so every screen asking
 * for a day in the same block shares one request and one cached answer (the API allows 31 days).
 */
const EPOCH_MONDAY = '2024-01-01'
export const BLOCK_DAYS = 28

export function blockStartOf(date: string): string {
  const weeks = Math.floor(daysFrom(EPOCH_MONDAY, mondayOf(date)) / 7)
  return addDays(EPOCH_MONDAY, Math.floor(weeks / 4) * BLOCK_DAYS)
}

/** The block starts that cover `from` to `to` (both included). */
export function blocksCovering(from: string, to: string): string[] {
  const starts: string[] = []
  for (let start = blockStartOf(from); start <= to; start = addDays(start, BLOCK_DAYS)) {
    starts.push(start)
  }
  return starts
}
