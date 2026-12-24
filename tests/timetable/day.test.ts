import { describe, expect, test } from 'bun:test'

import { dayStateOf, toClasses, type Cls } from '../../src/shared/timetable/model'
import type { Occurrence, Semester } from '../../src/timetable/api'

/** A class of the day by its name and times ("10-14"). */
const classes = (...list: [name: string, times: string, date?: string][]): Cls[] =>
  toClasses(
    list.map(([name, times, date = '2026-11-10']) => {
      const [from, to] = times.split('-')
      return {
        date,
        startsAt: `${from}:00:00`,
        endsAt: `${to}:00:00`,
        slotId: name,
        subjectId: name,
        subject: name,
        shortName: name,
        kinds: ['lab'],
      } as unknown as Occurrence
    }),
  )

const semester = {
  weeks: Array.from({ length: 14 }, (_, i) => ({
    number: i + 1,
    startsOn: new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10),
  })),
  nonTeachingDays: [{ date: '2026-12-01', reason: { ro: 'Ziua Națională', en: 'National Day' } }],
  breaks: [],
} as unknown as Semester

const at = (list: Cls[], time: string, date = '2026-11-10') => {
  const [h, m] = time.split(':').map(Number)
  return dayStateOf(list, semester, { date, minutes: h * 60 + m })
}
const names = (state: ReturnType<typeof at>) => ({
  kind: state.kind,
  cls: 'cls' in state ? state.cls.o.shortName : null,
  then: 'then' in state ? (state.then?.o.shortName ?? null) : undefined,
  next: 'next' in state ? (state.next?.o.shortName ?? null) : undefined,
})

describe('classes that overlap', () => {
  const day = classes(['PROJ', '10-14'], ['LAB', '12-14'], ['PC', '08-10', '2026-11-11'])

  test('in the long one: the lab inside it is next, not tomorrow', () => {
    expect(names(at(day, '11:50'))).toMatchObject({ kind: 'now', cls: 'PROJ', next: 'LAB' })
    expect(at(day, '11:50')).toMatchObject({ after: null })
  })

  test('both on: the other one is still named', () => {
    expect(names(at(day, '12:30'))).toMatchObject({ kind: 'now', cls: 'PROJ', next: 'LAB' })
  })

  test('two at the same time are not "your only class today"', () => {
    const both = classes(['A', '10-12'], ['B', '10-12'])
    expect(names(at(both, '08:00'))).toMatchObject({ kind: 'later', cls: 'A', then: 'B' })
    expect(names(at(both, '09:50'))).toMatchObject({ kind: 'soon', cls: 'A', then: 'B' })
  })

  test('free time counts from the end of the longest one', () => {
    const list = classes(['LONG', '08-12'], ['SHORT', '09-10'], ['LATE', '14-16'])
    expect(at(list, '12:30')).toMatchObject({ kind: 'break', since: 12 * 60 })
  })
})

test('one after the other stays as it was', () => {
  const day = classes(['A', '08-10'], ['B', '10-12'], ['C', '14-16'])
  expect(names(at(day, '07:00'))).toMatchObject({ kind: 'later', cls: 'A', then: 'B' })
  expect(names(at(day, '09:00'))).toMatchObject({ kind: 'now', cls: 'A', next: 'B' })
  expect(names(at(day, '15:00'))).toMatchObject({ kind: 'now', cls: 'C', next: null })
  expect(names(at(day, '13:50'))).toMatchObject({ kind: 'soon', cls: 'C', then: null })
})

describe('a day without classes', () => {
  const why = (date: string) => {
    const state = at([], '09:00', date)
    return state.kind === 'off' ? state.why : state.kind
  }

  test('in a teaching week it is free', () => {
    expect(why('2026-11-10')).toBe('none')
    expect(why('2026-11-14')).toBe('weekend')
    expect(why('2026-12-01')).toBe('holiday')
    expect(why('2027-01-10')).toBe('weekend')
  })

  test("outside the semester's weeks it isn't, on a weekend neither", () => {
    expect(why('2027-01-12')).toBe('outside')
    expect(why('2027-01-16')).toBe('outside')
    // Between semesters the API answers with the one to come.
    expect(why('2026-09-29')).toBe('outside')
  })
})
