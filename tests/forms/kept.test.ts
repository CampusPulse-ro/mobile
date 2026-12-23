/** Answers that were being sent when no answer came: kept, also when the app is closed. */
import '../assign/phone'

import { beforeEach, expect, test } from 'bun:test'

import { ApiError } from '../../src/api/http'
import { disk } from '../assign/phone'

const { forgetSends, leftUntold } = await import('../../src/api/once')
const { changeKept, dropAnswers, forgetKept, keepAnswers, keptAnswers, keptNames } =
  await import('../../src/forms/kept')
const { questionnaireArrived } = await import('../../src/forms/arrived')
const { openAnswers } = await import('../../src/forms/start')
type Latest = import('../../src/forms/arrived').Latest

const key = 'questionnaire-204'
const pages = [1, 2, 3].map((page) => ({ page, hasPrevious: page > 1, hasNext: page < 3 }))
const begun: Latest = { id: 7, status: 'begun', at: null }
let now: Latest = begun
let gone = false
const kind = {
  key,
  look: { read: async () => now, arrived: questionnaireArrived },
  read: async (page: number) => {
    if (gone && page > 1) throw new ApiError(404, {})
    return pages[page - 1]!
  },
}
const send = () =>
  keepAnswers(key, {
    name: 'Lab feedback',
    page: pages[2],
    drafts: { 4: { value: 'mine' } },
    what: 'w',
    before: begun,
  })
/** Closes the app: only what is on the phone's disk is left. */
const restart = () => {
  const files = [...disk]
  forgetKept()
  forgetSends()
  for (const [uri, text] of files) disk.set(uri, text)
}

beforeEach(() => {
  forgetKept()
  forgetSends()
  disk.clear()
  now = begun
  gone = false
})

test('the app is closed: it opens on that page, with what was changed since', async () => {
  send()
  changeKept(key, { 4: { value: 'mine, longer' } })
  restart()
  expect(await openAnswers(kind)).toBe(pages[2]!)
  expect(keptAnswers(key)?.drafts).toEqual({ 4: { value: 'mine, longer' } })
  expect(keptAnswers(key)?.what).toBe('w')
})

test('it arrived meanwhile: said so, and nothing is kept', async () => {
  send()
  restart()
  now = { id: 7, status: 'sent', at: null }
  expect(await openAnswers(kind)).toBe('arrived')
  expect(keptAnswers(key)).toBeNull()
  expect(await openAnswers(kind)).toBe(pages[0]!)
})

test("Campus Virtual doesn't tell: the next send warns that it could be there twice", async () => {
  send()
  restart()
  now = { id: 7, status: 'unknown', at: null }
  expect(await openAnswers(kind)).toBe(pages[2]!)
  expect(leftUntold(key)).toBe(true)
})

test('what was begun is gone: from the first page, and the answers wait for theirs', async () => {
  send()
  now = null
  gone = true
  expect(await openAnswers(kind)).toBe(pages[0]!)
  expect(keptAnswers(key)).not.toBeNull()
})

test('signing out names them; once they arrived there is nothing to name', () => {
  send()
  restart()
  expect(keptNames()).toEqual(['Lab feedback'])
  dropAnswers(key)
  expect(keptNames()).toEqual([])
  restart()
  expect(keptNames()).toEqual([])
})
