/** The one item named for a course: what is due next, not the oldest late work. */
import { expect, test } from 'bun:test'

import { nextDueOf, type DueItem } from '../../src/deadlines/items'

const NOW = 1000
const item = (dueAt: number, more: Partial<DueItem> = {}, course = 7) =>
  ({
    source: 'cv',
    key: `cv:${dueAt}`,
    dueAt,
    done: false,
    closed: false,
    deadline: { course: { id: course } },
    ...more,
  }) as DueItem
const at = (items: DueItem[]) => nextDueOf(items, 7, NOW)?.dueAt ?? null

test('what is due next, whatever is late', () => {
  expect(at([item(100), item(900), item(1200), item(1500)])).toBe(1200)
})

test('the newest late one when nothing else is due', () => {
  expect(at([item(100), item(900)])).toBe(900)
})

test('not one past its cut-off, nor one of another course', () => {
  expect(at([item(900, { closed: true } as Partial<DueItem>), item(1200, {}, 8)])).toBe(null)
  expect(at([])).toBe(null)
})
