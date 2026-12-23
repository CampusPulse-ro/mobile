/** Sending something that must never be there twice. */
import { beforeEach, expect, test } from 'bun:test'

import { ApiError, fateOf } from '../../src/api/http'
import { byCount, forgetSends, leftUntold, recallSend, sendOnce } from '../../src/api/once'
import { pass, resetTime } from '../clock'

let there = 0
let blind = false
let posts = 0
/** Sends, with what the request does. */
async function send(post: () => void, what = 'a') {
  let result: string | null = null
  void sendOnce(
    'feedback-5',
    what,
    byCount(async () => ({ count: there, blind })),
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

test('sent, and only reading it again failed: it is there', async () => {
  const written = () => {
    throw new ApiError(502, { type: 'campus-virtual-written', differs: [4] })
  }
  expect(await send(written)).toBe('done')
  expect(await send(() => undefined, 'b')).toBe('done')
  expect(posts).toBe(2)
})

test('one from before the app was closed is looked for first', async () => {
  there = 3
  recallSend('feedback-5', { before: { count: 2 }, what: 'a' })
  expect(await send(() => undefined)).toBe('done')
  expect(posts).toBe(0)
})

test('a refusal is a refusal', async () => {
  const refuse = () => {
    throw new ApiError(422, { type: 'campus-virtual-write-refused' })
  }
  expect(await send(refuse)).toBe('refused: campus-virtual-write-refused')
})

test("refused, and an earlier try of the same request isn't there either: its reason counts", async () => {
  const refuse = () => {
    throw new ApiError(409, { type: 'campus-virtual-not-allowed', mayBeWritten: true })
  }
  expect(await send(refuse)).toBe('refused: campus-virtual-not-allowed')
})

test('refused, because the try before it is there', async () => {
  const refuse = () => {
    there++
    throw new ApiError(409, { type: 'campus-virtual-not-allowed', mayBeWritten: true })
  }
  expect(await send(refuse)).toBe('done')
})

/** The table in the API's README. */
const LIMIT = 'https://tools.ietf.org/html/rfc9110#section-15.6.5'
const TABLE: [string, number, unknown, 'made' | 'unknown' | 'not'][] = [
  ['made, only not read again', 502, { type: 'campus-virtual-written' }, 'made'],
  ['Campus Virtual not reached', 502, { type: 'campus-virtual-unavailable' }, 'not'],
  [
    'Campus Virtual without an answer to the write',
    502,
    { type: 'campus-virtual-unavailable', mayBeWritten: true },
    'unknown',
  ],
  ["Campus Virtual's own error", 502, { type: 'campus-virtual-error' }, 'not'],
  ["the API's time limit", 504, { type: LIMIT }, 'not'],
  ["a gateway's", 504, '<html>', 'unknown'],
  ["a gateway's, without a body", 502, null, 'unknown'],
  ['the API failed', 500, { type: LIMIT.replace('6.5', '6.1') }, 'unknown'],
  ['a refusal', 422, { type: 'campus-virtual-write-refused' }, 'not'],
  [
    'a refusal after an earlier try',
    409,
    { type: 'campus-virtual-not-allowed', mayBeWritten: true },
    'unknown',
  ],
]
for (const [what, status, body, fate] of TABLE)
  test(`${what}: ${fate}`, () => {
    expect(fateOf(new ApiError(status, body))).toBe(fate)
  })

test('no answer at all', () => {
  expect(fateOf(new TypeError('Network request failed'))).toBe('unknown')
})
