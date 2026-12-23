/** What was saved, read into memory each time Campus Virtual's access ends. */
import { QueryClient } from '@tanstack/react-query'
import { beforeEach, expect, mock, test } from 'bun:test'

let reads = 0
let finish: () => void = () => undefined
mock.module('@/api/queryClient', () => ({
  // The files after this one get it too.
  queryClient: new QueryClient(),
  showStored: () => {
    reads++
    return new Promise<void>((resolve) => (finish = resolve))
  },
}))
const { forgetShown, isShown, showKept } = await import('../../src/campusVirtual/kept')

beforeEach(() => {
  forgetShown()
  reads = 0
})
const read = async (end: string) => {
  const done = showKept(end)
  finish()
  await done
}

test('once for each end, however many screens ask', async () => {
  const first = showKept('1 March')
  void showKept('1 March')
  expect([reads, isShown()]).toEqual([1, false])
  finish()
  await first
  void showKept('1 March')
  expect([reads, isShown()]).toEqual([1, true])
})

test('connected again, and it ends once more: read again', async () => {
  await read('1 March')
  forgetShown()
  expect(isShown()).toBe(false)
  await read('24 May')
  expect([reads, isShown()]).toEqual([2, true])
})

test('ended on another day without anyone seeing it connected: read again too', async () => {
  await read('1 March')
  await read('24 May')
  expect(reads).toBe(2)
})

test('signed out while it was read: nothing is there for the next student', async () => {
  const late = showKept('')
  forgetShown()
  finish()
  await late
  expect(isShown()).toBe(false)
  await read('')
  expect([reads, isShown()]).toEqual([2, true])
})
