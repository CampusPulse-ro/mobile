import { mock, expect, test } from 'bun:test'

import type { Occurrence } from '../../src/timetable/api'

/** What the phone has stored of the timetable. */
let stored: { occurrences: Partial<Occurrence>[]; from?: string; readAt?: string }[] = []
mock.module('@/api/cacheStore', () => ({
  readStoredUnder: async () =>
    stored.map(({ from = '2026-12-14', readAt, ...data }) => ({
      queryKey: ['me', 'timetable', from],
      dataUpdatedAt: readAt ? Date.parse(readAt) : Infinity,
      data,
    })),
}))
const { msToNextChange, nextClass, readDay } = await import('../../src/widget/nextClass')

const lab = (date: string, startsAt: string, endsAt: string) =>
  ({
    date,
    startsAt,
    endsAt,
    slotId: `${date} ${startsAt}`,
    kinds: ['lab'],
    subject: 'MSA',
  }) as never

/** The widget at a campus time, and when it is redrawn. */
async function at(when: string) {
  const now = new Date(when)
  const state = await nextClass(now)
  return { kind: state.kind, minutes: msToNextChange(state, now) / 60_000 }
}

test('redrawn when the class starts and when it ends, and at midnight', async () => {
  stored = [
    { occurrences: [lab('2026-12-14', '08:00', '10:00'), lab('2026-12-14', '12:00', '14:00')] },
    { occurrences: [lab('2026-12-15', '08:00', '10:00')] },
  ]
  expect(await at('2026-12-14T07:30:00+02:00')).toEqual({ kind: 'next', minutes: 30 })
  expect(await at('2026-12-14T09:59:30+02:00')).toEqual({ kind: 'now', minutes: 0.5 })
  expect(await at('2026-12-14T10:00:00+02:00')).toEqual({ kind: 'next', minutes: 120 })
  expect(await at('2026-12-14T22:00:00+02:00')).toEqual({ kind: 'next', minutes: 120 })
  expect(await at('2026-12-15T23:00:00+02:00')).toEqual({ kind: 'none', minutes: 60 })
})

test('signed out: nothing stored, so no class of the student who left', async () => {
  stored = []
  expect((await at('2026-12-14T07:30:00+02:00')).kind).toBe('noData')
})

test('a copy older than a day says when it was read', async () => {
  const readAt = async (when: string) => {
    const state = await nextClass(new Date(when))
    return 'readAt' in state && state.readAt ? new Date(state.readAt).toISOString() : null
  }
  const monday = '2026-12-14T06:00:00.000Z'
  stored = [
    { from: '2026-11-16', readAt: '2026-12-08T06:00:00Z', occurrences: [] },
    { readAt: monday, occurrences: [lab('2026-12-15', '10:00', '12:00')] },
    { from: '2027-01-11', readAt: '2026-12-10T06:00:00Z', occurrences: [] },
  ]
  // The four weeks before are over, and those after the next class say nothing about it.
  expect(await readAt('2026-12-15T07:59:00+02:00')).toBeNull()
  expect(await readAt('2026-12-15T08:01:00+02:00')).toBe(monday)
  expect(await readAt('2026-12-15T11:00:00+02:00')).toBe(monday)
  // "Nothing coming up" speaks of all that is stored from today on.
  expect(await readAt('2026-12-15T13:00:00+02:00')).toBe('2026-12-10T06:00:00.000Z')
})

test("a week ago is said with its date: it has today's weekday", () => {
  const now = Date.parse('2026-12-21T07:00:00+02:00')
  expect(readDay(Date.parse('2026-12-15T08:00:00+02:00'), now)).toEqual({ weekday: 'long' })
  expect(readDay(Date.parse('2026-12-14T08:00:00+02:00'), now).month).toBe('long')
})
