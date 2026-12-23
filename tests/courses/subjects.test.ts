import { describe, expect, test } from 'bun:test'

import { nextOfEach } from '../../src/courses/subjects'
import type { Cls } from '../../src/shared/timetable/model'

const cls = (subjectId: string, date: string, start: number) =>
  ({ date, start, end: start + 120, o: { subjectId } }) as unknown as Cls

describe("the timetable's subjects on Courses", () => {
  test('each subject once, with its next class, in the order they come', () => {
    const coming = [
      cls('msa', '2027-01-13', 480),
      cls('dsa', '2027-01-13', 600),
      cls('msa', '2027-01-14', 480),
      cls('ml', '2027-01-15', 480),
      cls('dsa', '2027-01-20', 600),
    ]
    expect(nextOfEach(coming).map((c) => [c.o.subjectId, c.date])).toEqual([
      ['msa', '2027-01-13'],
      ['dsa', '2027-01-13'],
      ['ml', '2027-01-15'],
    ])
  })

  test('nothing without classes', () => {
    expect(nextOfEach([])).toEqual([])
  })
})
