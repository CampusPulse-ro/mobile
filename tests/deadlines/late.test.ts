/** The late ones on Deadlines: the newest three, so they don't hide what is due next. */
import { expect, test } from 'bun:test'

import { lateFirst, type DueItem } from '../../src/deadlines/items'

const late = (...dueAt: number[]) => dueAt.map((at) => ({ key: `own:${at}`, dueAt: at }) as DueItem)
const at = (items: DueItem[]) => items.map((item) => item.dueAt)

test('three or fewer all show, the last to pass first', () => {
  const { shown, more } = lateFirst(late(1, 2, 3), false)
  expect(at(shown)).toEqual([3, 2, 1])
  expect(more).toBe(0)
})

test('of more only the last three, until all are asked for', () => {
  const items = late(1, 2, 3, 4, 5)
  expect(at(lateFirst(items, false).shown)).toEqual([5, 4, 3])
  expect(lateFirst(items, false).more).toBe(2)
  expect(at(lateFirst(items, true).shown)).toEqual([5, 4, 3, 2, 1])
})

test('one ticked off brings the next in', () => {
  expect(at(lateFirst(late(1, 2, 3, 4), false).shown)).toEqual([4, 3, 2])
  expect(at(lateFirst(late(1, 2, 3), false).shown)).toEqual([3, 2, 1])
})
