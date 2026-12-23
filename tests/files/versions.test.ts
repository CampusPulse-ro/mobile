/** Which copies on the phone are still the file Campus Virtual has. */
import { expect, test } from 'bun:test'

import { askLink, isCurrent, mustAsk } from '../../src/files/versions'

const at = (date: string) => Date.parse(date)
const copy = (modifiedAt: string | null, storedAt: string) => ({
  modifiedAt,
  storedAt: at(storedAt),
})

test('a dated copy is current while the file has the same date, however it is written', () => {
  const kept = copy('2026-12-07T14:39:19+00:00', '2026-12-10T08:00:00Z')
  expect(isCurrent(kept, { modifiedAt: '2026-12-07T14:39:19.000Z' })).toBe(true)
  expect(isCurrent(kept, { modifiedAt: '2026-12-12T09:00:00Z' })).toBe(false)
  expect(isCurrent(kept, { modifiedAt: null })).toBe(true)
})

test('one stored without its date is, until the file changes after that', () => {
  const kept = copy(null, '2026-12-10T08:00:00Z')
  expect(isCurrent(kept, { modifiedAt: '2026-12-07T14:39:19Z' })).toBe(true)
  expect(isCurrent(kept, { modifiedAt: '2026-12-12T09:00:00Z' })).toBe(false)
})

test('Campus Virtual is asked only without a date, and not for a copy of ten minutes', () => {
  const kept = copy(null, '2026-12-10T08:00:00Z')
  expect(mustAsk(kept, { modifiedAt: null }, at('2026-12-10T08:05:00Z'))).toBe(false)
  expect(mustAsk(kept, { modifiedAt: null }, at('2026-12-10T08:11:00Z'))).toBe(true)
  expect(mustAsk(kept, { modifiedAt: '2026-12-07' }, at('2026-12-11T08:00:00Z'))).toBe(false)
})

/** Asks a link that answers so; what was asked for, and what came of it. */
async function ask(status: number, headers: Record<string, string> = {}) {
  const real = globalThis.fetch
  const asked: (string | null)[] = []
  globalThis.fetch = (async (_: string, init?: RequestInit) => {
    asked.push(new Headers(init?.headers).get('Range'))
    return new Response('x', { status, headers })
  }) as unknown as typeof fetch
  const answer = await askLink('http://link').catch((error: Error) => error.message)
  globalThis.fetch = real
  return { asked, answer }
}

test('a link is asked for one byte, and says the date', async () => {
  expect(await ask(206, { 'Last-Modified': 'Mon, 07 Dec 2026 14:39:19 GMT' })).toEqual({
    asked: ['bytes=0-0'],
    answer: { readable: true, modifiedAt: '2026-12-07T14:39:19.000Z' },
  })
})

test('a link that fails has no date; one that finds nothing says so', async () => {
  const dated = { 'Last-Modified': 'Mon, 07 Dec 2026 14:39:19 GMT' }
  expect((await ask(502, dated)).answer).toEqual({ readable: false, modifiedAt: null })
  expect((await ask(206)).answer).toEqual({ readable: true, modifiedAt: null })
  expect((await ask(404)).answer).toBe('status 404')
})
