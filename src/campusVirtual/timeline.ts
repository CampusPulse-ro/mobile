/** How Campus Virtual's timeline is read for the lists: how far back, and all of it. */
const DAY = 86_400_000

/** Campus Virtual answers at most this many entries, the earliest first (the API's `MaxEvents`). */
export const PER_READ = 50

/** Late work goes back at least this far, also in a semester's first days. */
const AT_LEAST = 30 * DAY
/** Between semesters, or when the calendar can't be read: a semester and its exams. */
const A_SEMESTER = 180 * DAY

/**
 * Where late work is read from (ms): the start of the semester, so what is still open doesn't leave
 * Overdue while it can be handed in, and last year's doesn't come back. `startsOn`: the first day of
 * the semester the API calls current, which between two semesters is the one to come.
 */
export function lateFrom(startsOn: string | null | undefined, now: number): number {
  const start = startsOn ? Date.parse(`${startsOn}T00:00:00Z`) : NaN
  return start <= now ? Math.min(start, now - AT_LEAST) : now - A_SEMESTER
}

type Entry = { id: number; dueAt: string }

/** Everything from `from` to `to` (ms): a full answer is asked on from its last entry. */
export async function readTimeline<T extends Entry>(
  from: number,
  to: number,
  readPart: (from: string, to: string) => Promise<T[]>,
): Promise<T[]> {
  const found = new Map<number, T>()
  for (let start = from; start <= to;) {
    const part = await readPart(new Date(start).toISOString(), new Date(to).toISOString())
    for (const entry of part) found.set(entry.id, entry)
    const last = part.at(-1)
    if (part.length < PER_READ || !last) break
    // More than a full answer at one time: on after it, or this would never end.
    start = Math.max(Date.parse(last.dueAt), start + 1000)
  }
  return [...found.values()]
}
