/** Campus Virtual's timeline, read whole: 50 entries an answer, and late work since the semester began. */
import { describe, expect, test } from 'bun:test'

import { lateFrom, PER_READ, readTimeline } from '../../src/campusVirtual/timeline'

const DAY = 86_400_000
const day = (date: string) => Date.parse(`${date}T00:00:00Z`)
const entry = (id: number, at: number) => ({ id, dueAt: new Date(at).toISOString() })

/** Campus Virtual: what lies in the range, the earliest first, at most 50. */
function answers(all: { id: number; dueAt: string }[]) {
  const asked: string[] = []
  const read = async (from: string, to: string) => {
    asked.push(from)
    if (asked.length > 20) throw new Error('asked without end')
    return all
      .filter(({ dueAt }) => Date.parse(dueAt) >= Date.parse(from) && dueAt <= to)
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id - b.id)
      .slice(0, PER_READ)
  }
  return { read, asked }
}

describe('all of it', () => {
  const now = day('2026-11-10')

  test('a short answer is the whole', async () => {
    const { read, asked } = answers([entry(1, now + DAY), entry(-60, now + 2 * DAY)])
    const found = await readTimeline(now, now + 180 * DAY, read)
    expect(found.map(({ id }) => id)).toEqual([1, -60])
    expect(asked.length).toBe(1)
  })

  test('62 are 62, each once and in order', async () => {
    const all = Array.from({ length: 62 }, (_, i) => entry(i + 1, now + i * DAY))
    const { read } = answers(all)
    const found = await readTimeline(now, now + 180 * DAY, read)
    expect(found.map(({ id }) => id)).toEqual(all.map(({ id }) => id))
  })

  test('70 at one time: it goes on after them, and ends', async () => {
    const all = Array.from({ length: 70 }, (_, i) => entry(i + 1, now + DAY))
    const { read } = answers([...all, entry(100, now + 2 * DAY)])
    const found = await readTimeline(now, now + 180 * DAY, read)
    expect(found.some(({ id }) => id === 100)).toBe(true)
  })
})

describe('how far back late work goes', () => {
  const now = Date.parse('2026-12-24T10:00:00Z')

  test("to the semester's first day", () => {
    expect(lateFrom('2026-09-28', now)).toBe(day('2026-09-28'))
  })

  test('at least 30 days, also in its first week', () => {
    expect(lateFrom('2026-12-21', now)).toBe(now - 30 * DAY)
  })

  test('between two semesters, or without a calendar: half a year', () => {
    expect(lateFrom('2027-02-22', now)).toBe(now - 180 * DAY)
    expect(lateFrom(null, now)).toBe(now - 180 * DAY)
    expect(lateFrom(undefined, now)).toBe(now - 180 * DAY)
  })
})
