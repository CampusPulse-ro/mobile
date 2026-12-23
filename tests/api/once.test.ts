/** Sending something that must never be there twice. */
import { beforeEach, expect, test } from 'bun:test'

import { ApiError } from '../../src/api/http'
import { begunAnew, forgetSends, leftUntold, sendOnce } from '../../src/api/once'
import { pass, resetTime } from '../clock'

let there = 0
let blind = false
let open: boolean | undefined
let posts = 0
const count = async () => ({ count: there, blind, open })
/** Sends, with what the request does. */
async function send(post: () => void, what = 'a') {
  let result: string | null = null
  void sendOnce('feedback-5', what, count, async () => {
    posts++
    post()
  }).then(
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
  open = undefined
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

test('anonymous answers saved page by page: begun before and not after is sent', async () => {
  blind = open = true
  const arrives = () => {
    open = false
    lost()
  }
  expect(await send(arrives)).toBe('done')
  expect(posts).toBe(1)
})

test('still begun: not sent, and the next try sends it', async () => {
  blind = open = true
  expect(await send(lost)).toBe('missing')
  expect(await send(() => (open = false))).toBe('done')
  expect(posts).toBe(2)
})

test('a page saved after a lost send begins a new one: then it cannot be told', async () => {
  blind = open = true
  expect(await send(lost)).toBe('missing')
  // It arrived after all, and Previous began another.
  begunAnew('feedback-5')
  open = false
  expect(await send(lost)).toBe('untold')
})

test('one page, never saved before: not begun says nothing', async () => {
  blind = true
  open = false
  expect(await send(lost)).toBe('untold')
})

test('a refusal is a refusal', async () => {
  const refuse = () => {
    throw new ApiError(422, { type: 'campus-virtual-write-refused' })
  }
  expect(await send(refuse)).toBe('refused: campus-virtual-write-refused')
})
