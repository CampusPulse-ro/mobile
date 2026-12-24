import { expect, test } from 'bun:test'

import { hasOlder } from '../../src/forums/older'

const of = (courseId: number, count: number) => Array.from({ length: count }, () => ({ courseId }))

test('older announcements: as the API says', () => {
  expect(hasOlder({ hasOlder: true, items: of(1, 3) })).toBe(true)
  expect(hasOlder({ hasOlder: false, items: of(1, 20) })).toBe(false)
})

test("without its word: at the list's limit, or at a course's", () => {
  expect(hasOlder({ items: [] })).toBe(false)
  expect(hasOlder({ items: [...of(1, 19), ...of(2, 19)] })).toBe(false)
  expect(hasOlder({ items: [...of(1, 3), ...of(2, 20)] })).toBe(true)
  expect(hasOlder({ items: [...of(1, 17), ...of(2, 17), ...of(3, 16)] })).toBe(true)
})
