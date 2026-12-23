/** What each semester still needs from the student, and on which days the app asks (the web's test). */
import { describe, expect, test } from 'bun:test'

import { addDays } from '../../src/shared/timetable/dates'
import type { Semester, StudentSettings } from '../../src/timetable/api'
import { needOn, needsOf, notBegun, stepFor } from '../../src/timetable/semesters'

const settings = (more: object, next?: object) =>
  ({
    studyGroup: { id: 'g1' },
    fromAnotherSemester: false,
    noLongerOffered: false,
    chooseSubjects: false,
    nextSemester: next
      ? { semesterId: 's2', number: 2, startsOn: '2027-02-22', pickGroupAgain: false, ...next }
      : null,
    ...more,
  }) as unknown as StudentSettings

describe('what a semester still needs', () => {
  test('is its group first, and only then its subjects', () => {
    const now = settings({ noLongerOffered: true, chooseSubjects: true })
    expect(needsOf(now)).toEqual([{ what: 'group', coming: null, why: 'noLongerOffered' }])
    const next = settings({}, { pickGroupAgain: true, chooseSubjects: true })
    expect(needsOf(next)).toMatchObject([{ what: 'group', coming: { number: 2 } }])
    expect(needsOf(settings({}))).toEqual([])
  })

  test('a notification opens the step of the semester that needs it, this one first', () => {
    expect(
      stepFor('subjects', settings({ chooseSubjects: true }, { chooseSubjects: true })),
    ).toEqual({ pathname: '/setup/subjects', params: { alone: '1' } })
    expect(stepFor('subjects', settings({}, { chooseSubjects: true }))).toEqual({
      pathname: '/setup/subjects',
      params: { semester: 's2', alone: '1' },
    })
    expect(stepFor('group', settings({}, { pickGroupAgain: true }))).toEqual({
      pathname: '/setup',
      params: { semester: 's2' },
    })
    // Settled since, or not known yet.
    expect(stepFor('group', settings({}))).toBe(null)
    expect(stepFor('group', undefined)).toBe(null)
  })
})

describe('what the timetable asks for', () => {
  const semester = (id: string, number: number, first: string) =>
    ({ id, number, weeks: [{ number: 1, startsOn: first }] }) as unknown as Semester
  const first = semester('s1', 1, '2026-09-28')
  const second = semester('s2', 2, '2027-02-22')
  const next = settings({}, { chooseSubjects: true })
  /** On the week of `monday`, looked at on `today`. */
  const on = (monday: string, today: string, from = next, current = first) =>
    needOn(from, current, { from: monday, to: addDays(monday, 6), today })

  test('is about the coming semester on its own days, whenever they are looked at', () => {
    expect(on('2027-02-22', '2026-12-23')?.coming?.number).toBe(2)
    expect(on('2026-12-21', '2026-12-23')).toBe(null)
  })

  test('is about the coming semester on this week too, from two weeks before it', () => {
    expect(on('2027-02-08', '2027-02-10')?.coming?.number).toBe(2)
    expect(on('2027-02-01', '2027-02-10')).toBe(null)
    expect(on('2027-02-01', '2027-02-04')).toBe(null)
  })

  test('is about each semester on its own days', () => {
    const both = settings({ chooseSubjects: true }, { chooseSubjects: true })
    expect(on('2027-01-18', '2027-01-20', both)?.coming).toBe(null)
    expect(on('2027-02-22', '2027-01-20', both)?.coming?.number).toBe(2)
    // The coming one is settled: its days have nothing to ask, whatever this one needs.
    const thisOne = settings({ chooseSubjects: true }, {})
    expect(on('2027-02-22', '2027-01-20', thisOne)).toBe(null)
  })

  // From the last classes of one semester on, the API's current semester is the next: all through the
  // exams, and in the two weeks before it begins.
  test('is about a semester that is current already but has not begun as a coming one', () => {
    const now = settings({ chooseSubjects: true })
    expect(on('2027-01-25', '2027-01-27', now, second)).toBe(null)
    expect(on('2027-02-22', '2027-01-27', now, second)?.coming).toEqual({
      semesterId: 's2',
      number: 2,
      startsOn: '2027-02-22',
    })
    expect(on('2027-02-08', '2027-02-10', now, second)?.coming?.number).toBe(2)
    expect(on('2027-02-22', '2027-02-22', now, second)).toEqual({ what: 'subjects', coming: null })
    expect(notBegun(second, '2027-02-22')).toBe(null)
  })

  test('waits until the settings and the semester speak of the same one', () => {
    const now = settings({ semesterId: 's2', chooseSubjects: true })
    expect(on('2027-02-08', '2027-02-10', now, first)).toBe(null)
    expect(on('2027-02-08', '2027-02-10', now, second)?.what).toBe('subjects')
  })
})
