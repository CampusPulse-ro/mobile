/** Sending something that must never be there twice. */
import { beforeEach, expect, test } from 'bun:test'

import { ApiError } from '../../src/api/http'
import { forgetSends, leftUntold, sendOnce, type Counted } from '../../src/api/once'
import { feedbackCount, questionnaireCount } from '../../src/forms/counted'
import { pass, resetTime } from '../clock'

let there = 0
let blind = false
let posts = 0
let count: () => Promise<Counted>
/** Sends, with what the request does. */
async function send(post: () => void, what = 'a') {
  let result: string | null = null
  void sendOnce(
    'feedback-5',
    what,
    () => count(),
    async () => {
      posts++
      post()
    },
  ).then(
    (sent) => (result = sent),
    (error: ApiError) => (result = `refused: ${error.type}`),
  )
  for (let i = 0; i < 30 && result === null; i++) await pass(1000)
  return result as string | null
}
const lost = () => {
  throw new TypeError('Network request failed')
}

beforeEach(() => {
  resetTime()
  forgetSends()
  there = posts = 0
  blind = false
  count = async () => ({ count: there, blind })
})

test('the answer is lost and it arrived: done, once', async () => {
  const arrives = () => {
    there++
    lost()
  }
  expect(await send(arrives)).toBe('done')
  expect(posts).toBe(1)
})

test('the answer is lost and it arrives after the last look: the next try sends nothing', async () => {
  expect(await send(lost)).toBe('missing')
  there++
  expect(await send(() => undefined)).toBe('done')
  expect(posts).toBe(1)
})

test("what Campus Virtual doesn't show can't be told, and that is remembered", async () => {
  blind = true
  expect(await send(lost)).toBe('untold')
  expect(leftUntold('feedback-5')).toBe(true)
  expect(await send(() => undefined)).toBe('done')
  expect(leftUntold('feedback-5')).toBe(false)
})

/** A questionnaire as Campus Virtual shows it: what was sent, and whether it takes answers. */
const questionnaire = (sent: number, canAnswer: boolean) => {
  const shown = { submissions: Array(sent).fill({}), canAnswer }
  count = async () => questionnaireCount(shown)
  return shown
}

test('a questionnaire that closes with begun answers lists them as sent: it cannot be told', async () => {
  const shown = questionnaire(1, true)
  const closes = () => {
    shown.submissions.push({})
    shown.canAnswer = false
    lost()
  }
  expect(await send(closes)).toBe('untold')
})

test('one more in a questionnaire that can still be answered is sent', async () => {
  const shown = questionnaire(1, true)
  const arrives = () => {
    shown.submissions.push({})
    lost()
  }
  expect(await send(arrives)).toBe('done')
  expect(await send(lost, 'b')).toBe('missing')
})

test('a questionnaire that lists none may just not show them', async () => {
  questionnaire(0, true)
  expect(await send(lost)).toBe('untold')
})

test('a feedback says whether it was submitted, and when', async () => {
  const shown = { submitted: false, submittedAt: null as string | null }
  count = async () => feedbackCount(shown)
  expect(await send(lost)).toBe('missing')
  const arrives = (at: string | null) => () => {
    Object.assign(shown, { submitted: true, submittedAt: at })
    lost()
  }
  expect(await send(arrives('2026-12-23T10:00:00Z'))).toBe('done')
  expect(await send(arrives('2026-12-23T11:00:00Z'))).toBe('done')
  // Anonymous: no time, so a second one doesn't show.
  forgetSends()
  Object.assign(shown, { submitted: true, submittedAt: null })
  expect(await send(arrives(null))).toBe('untold')
})

test('a refusal is a refusal', async () => {
  const refuse = () => {
    throw new ApiError(422, { type: 'campus-virtual-write-refused' })
  }
  expect(await send(refuse)).toBe('refused: campus-virtual-write-refused')
})
