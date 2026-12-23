import { expect, test } from 'bun:test'

import { answersOf, draftsOf } from '../../src/questionnaire/answers'
import type { Question } from '../../src/questionnaire/api'

const essay = (value: string | null) =>
  ({
    id: 7,
    kind: 'essay',
    options: [],
    answer: value === null ? null : { questionId: 7, value },
  }) as unknown as Question

const WRITTEN = 'First line: a List<int> & a <b>\n\nSecond paragraph\n  indented'

test('a long answer shows as it was written, and goes back untouched', () => {
  const page = [essay(WRITTEN)]
  const drafts = draftsOf(page)
  expect(drafts[7].value).toBe(WRITTEN)
  expect(answersOf(page, drafts)).toEqual([{ questionId: 7, value: WRITTEN }])
})

test('a changed one goes as it is now, an emptied one is left out, which clears it', () => {
  const page = [essay(WRITTEN)]
  expect(answersOf(page, { 7: { value: 'if (a < b)\nreturn' } })).toEqual([
    { questionId: 7, value: 'if (a < b)\nreturn' },
  ])
  expect(answersOf(page, { 7: { value: '' } })).toEqual([])
  expect(answersOf([essay(null)], draftsOf([essay(null)]))).toEqual([])
})
