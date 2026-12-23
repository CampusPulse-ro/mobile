import { mock, expect, test } from 'bun:test'

import type { Occurrence } from '../../src/timetable/api'

/** What the phone has stored of the timetable. */
let stored: { occurrences: Partial<Occurrence>[] }[] = []
mock.module('@/api/cacheStore', () => ({
  readStoredUnder: async () => stored.map((data) => ({ data })),
}))
const { msToNextChange, nextClass } = await import('../../src/widget/nextClass')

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
