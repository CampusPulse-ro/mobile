import { describe, expect, test } from 'bun:test'

import type { Contents, Item, Section } from '../../src/courses/api'
import { retagsOf, retagsWith, withRetag } from '../../src/courses/retag'

const section = (id: number, more: Partial<Section> = {}, inside: Section[] = []) =>
  ({
    id,
    name: `Section ${id}`,
    part: 'other',
    partSource: 'none',
    retagged: false,
    items: inside.map((subsection) => ({ part: 'other', partSource: 'none', subsection }) as Item),
    ...more,
  }) as Section

const mine = (part: Section['part']) => ({ part, partSource: 'student', retagged: true }) as const
const contents = (...sections: Section[]) => ({ mode: 'parts', sections }) as unknown as Contents

describe('what goes out', () => {
  const course = contents(
    section(1, mine('lab')),
    section(2),
    section(3, {}, [section(4, mine('exam'))]),
  )

  test('a change goes with every one made before, in subsections too', () => {
    expect(retagsWith(course, { sectionId: 2, part: 'course' })).toEqual({
      1: 'lab',
      2: 'course',
      4: 'exam',
    })
  })

  test('two changes one after the other', () => {
    const next = withRetag(course, { sectionId: 2, part: 'course' })
    expect(retagsWith(next, { sectionId: 3, part: 'seminar' })).toEqual({
      1: 'lab',
      2: 'course',
      3: 'seminar',
      4: 'exam',
    })
  })

  test('undoing the first change leaves none for that section', () => {
    const next = withRetag(course, { sectionId: 2, part: 'course' })
    expect(retagsWith(next, { sectionId: 2, part: null })).toEqual({ 1: 'lab', 4: 'exam' })
  })
})

test('a subsection follows its section on the page, and is not a change of its own', () => {
  const course = contents(section(1, {}, [section(2), section(3, { partSource: 'section' })]))
  const next = withRetag(course, { sectionId: 1, part: 'lab' })
  const [first, second] = next.sections[0].items.map((item) => item.subsection)
  expect(first?.part).toBe('lab')
  expect(second?.part).toBe('other')
  expect(retagsOf(next)).toEqual({ 1: 'lab' })
})
