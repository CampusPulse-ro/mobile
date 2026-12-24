/** Messages on their way: never lost, never twice, and only Campus Virtual's no is called that. */
import '../assign/phone'

import { beforeEach, expect, mock, test } from 'bun:test'

import { ApiError } from '../../src/api/http'
import type { Message } from '../../src/messages/api'
import type { Pending } from '../../src/messages/outbox'
import { disk } from '../assign/phone'
import { pass, resetTime } from '../clock'

/** What Campus Virtual has, and what a send does. */
let there: Message[] = []
let onSend: (text: string) => void = () => undefined
let sends = 0
let readable = true
let nextId = 100
/** What the phone's copy of the conversation has. */
let known: Message[] = []
const post = (text: string, sentAt = new Date(Date.now()).toISOString()) =>
  there.push({ id: String(nextId++), text, own: true, sentAt } as Message)

mock.module('@/messages/api', () => ({
  conversationIdOf: async () => '7',
  knownMessages: () => known,
  readLatest: async () => {
    if (!readable) throw new TypeError('Network request failed')
    return { messages: there }
  },
  refreshLists: () => undefined,
  startConversation: async () => ({ conversation: { id: '7' } }),
  sendMessage: async (_: string, text: string) => {
    sends++
    onSend(text)
  },
}))
const { heardServerTime } = await import('../../src/api/serverTime')
const { arrived, forgetOutbox, reconcile, send, tryAgain } =
  await import('../../src/messages/outbox')

const TO = { key: 'c7', conversationId: '7', userId: null, name: 'Ana' }
const waiting = (): Pending[] => JSON.parse(disk.get('doc/outbox.json') ?? '{}').c7 ?? []

beforeEach(() => {
  resetTime()
  forgetOutbox()
  disk.clear()
  there = []
  known = []
  heardServerTime(new Date(Date.now()).toUTCString())
  sends = 0
  readable = true
  onSend = (text) => post(text)
})

test('the answer is lost, and it had arrived', async () => {
  onSend = (text) => {
    post(text)
    throw new TypeError('Network request failed')
  }
  send(TO, 'da')
  await pass(20_000)
  expect(waiting()).toEqual([])
  expect(sends).toBe(1)
})

test('an earlier message with the same words is not this one', async () => {
  post('da', new Date(Date.now() - 60 * 60_000).toISOString())
  onSend = () => {
    throw new TypeError('Network request failed')
  }
  send(TO, 'da')
  await pass(20_000)
  expect(waiting().map((p) => [p.text, p.state, p.unsure])).toEqual([['da', 'failed', true]])
  expect(arrived(waiting()[0], there)).toBe(undefined)
})

test('Try again looks first: one that came late is not sent twice', async () => {
  onSend = () => {
    throw new TypeError('Network request failed')
  }
  send(TO, 'pe la 10')
  await pass(20_000)
  post('pe la 10')
  tryAgain(TO, waiting()[0].id)
  await pass(1000)
  expect(waiting()).toEqual([])
  expect(sends).toBe(1)
})

test("sent, but the conversation couldn't be read after it: it isn't sent again", async () => {
  onSend = (text) => {
    post(text)
    readable = false
    throw new ApiError(502, { type: 'campus-virtual-written' })
  }
  send(TO, 'da')
  await pass(20_000)
  expect(waiting()).toEqual([])
  expect(sends).toBe(1)
})

test('nothing was written: it says so at once, without looking for it', async () => {
  onSend = () => {
    throw new ApiError(502, { type: 'campus-virtual-unavailable' })
  }
  send(TO, 'da')
  await pass(1000)
  expect(waiting().map((p) => [p.state, p.unsure, p.refused])).toEqual([['failed', false, false]])
})

test("only Campus Virtual's own no is called that", async () => {
  const outcome = async (error: ApiError) => {
    onSend = () => {
      throw error
    }
    send(TO, 'salut')
    await pass(1000)
    const { refused, until } = waiting()[0]
    forgetOutbox()
    disk.clear()
    return { refused, minutes: until ? (until - Date.now() + 1000) / 60_000 : null }
  }
  const no = new ApiError(422, { type: 'campus-virtual-write-refused' })
  expect(await outcome(no)).toEqual({ refused: true, minutes: null })
  expect(await outcome(new ApiError(429, null, '120'))).toEqual({ refused: false, minutes: 2 })
  expect(await outcome(new ApiError(401, null))).toEqual({ refused: false, minutes: null })
  const gone = new ApiError(409, { type: 'campus-virtual-reconnect' })
  expect(await outcome(gone)).toEqual({ refused: false, minutes: null })
})

const MINUTE = 60_000
/** The phone's clock is this far from the real time, which Campus Virtual and our server have. */
const phoneIsAhead = (ms: number) => {
  heardServerTime(new Date(Date.now() - ms).toUTCString())
  onSend = (text) => {
    post(text, new Date(Date.now() - ms).toISOString())
    throw new TypeError('Network request failed')
  }
}

test("a phone's clock that is hours off: a message that arrived is found, and not sent twice", async () => {
  for (const ahead of [3 * MINUTE, 120 * MINUTE, -120 * MINUTE]) {
    phoneIsAhead(ahead)
    send(TO, `off by ${ahead}`)
    await pass(20_000)
    expect(waiting()).toEqual([])
  }
  expect(sends).toBe(3)
})

test('an earlier message with the same words, not on the phone yet, is still not this one', async () => {
  phoneIsAhead(120 * MINUTE)
  // From a laptop, an hour ago.
  post('da', new Date(Date.now() - 180 * MINUTE).toISOString())
  onSend = () => {
    throw new TypeError('Network request failed')
  }
  send(TO, 'da')
  await pass(20_000)
  expect(waiting().map((p) => [p.state, p.unsure])).toEqual([['failed', true]])
})

test("without the server's time the order says it", () => {
  const mine = { text: 'da', after: 99, at: Date.now() + 60 * MINUTE, wentAt: null } as Pending
  post('da')
  const [message] = there
  expect(arrived(mine, [{ ...message, id: '100' }])?.id).toBe('100')
  expect(arrived(mine, [{ ...message, id: '99' }])).toBe(undefined)
})

test('a message that surely did not go stays, whatever has the same words', async () => {
  onSend = () => {
    throw new ApiError(502, { type: 'campus-virtual-unavailable' })
  }
  send(TO, 'da')
  await pass(20_000)
  expect(waiting()[0].unsure).toBe(false)
  post('da')
  reconcile(TO.key, there)
  expect(waiting().length).toBe(1)
})
