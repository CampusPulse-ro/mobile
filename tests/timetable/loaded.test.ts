import { expect, test } from 'bun:test'

import { importedAt, toPickAgain } from '../../src/timetable/loaded'

const msa = { subjectId: 'a', name: 'Mobile systems', shortName: 'MSA' }
const pc = { subjectId: 'b', name: 'Compilers', shortName: null }

test("the day's own workbook: another semester's block may come from another one", () => {
  const blocks = [
    { from: '2027-01-11', to: '2027-02-07', importedAt: '2026-10-03T08:00:00Z' },
    { from: '2027-02-08', to: '2027-03-07', importedAt: '2027-02-01T08:00:00Z' },
  ]
  expect(importedAt(blocks, '2027-02-07')).toBe('2026-10-03T08:00:00Z')
  expect(importedAt(blocks, '2027-02-08')).toBe('2027-02-01T08:00:00Z')
  expect(importedAt(blocks, '2027-04-01')).toBeNull()
  expect(importedAt([{ from: '2027-01-11', to: '2027-02-07' }], '2027-01-12')).toBeNull()
})

test('a subject whose time is gone is named once', () => {
  const block = { from: '', to: '' }
  expect(toPickAgain([block])).toEqual([])
  expect(
    toPickAgain([
      { ...block, pickTimeAgain: [msa] },
      { ...block, pickTimeAgain: [msa, pc] },
    ]),
  ).toEqual([msa, pc])
})
