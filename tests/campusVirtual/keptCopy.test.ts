import { expect, test } from 'bun:test'

import { copyThenNow } from '@/campusVirtual/keptCopy'

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

/** An API whose kept copy is so old; `now` answers a read on Campus Virtual itself. */
function api(age: number, now: () => Promise<{ asOf: string; what: string }>) {
  const asked: boolean[] = []
  const shown: string[] = []
  const answer = copyThenNow(
    (fresh) => {
      asked.push(fresh)
      return fresh ? now() : Promise.resolve({ asOf: minutesAgo(age), what: 'copy' })
    },
    (copy) => shown.push(copy.what),
  )
  return { asked, shown, answer }
}
const newest = () => Promise.resolve({ asOf: minutesAgo(0), what: 'newest' })

test('a copy of the last minutes is enough', async () => {
  const { asked, shown, answer } = api(14, newest)
  expect((await answer).what).toBe('copy')
  expect(asked).toEqual([false])
  expect(shown).toEqual([])
})

test('an older one is shown, and Campus Virtual is read behind it', async () => {
  const { asked, shown, answer } = api(16, newest)
  expect((await answer).what).toBe('newest')
  expect(asked).toEqual([false, true])
  expect(shown).toEqual(['copy'])
})

test('when that read fails the copy stays, and the failure is told', async () => {
  const { shown, answer } = api(50, () => Promise.reject(new Error('Campus Virtual is down')))
  const told = await answer.then(
    () => null,
    (error: Error) => error.message,
  )
  expect(told).toBe('Campus Virtual is down')
  expect(shown).toEqual(['copy'])
})

test("an API that doesn't say how old its answer is read it just now", async () => {
  const asked: boolean[] = []
  await copyThenNow(
    (fresh) => {
      asked.push(fresh)
      return Promise.resolve({} as { asOf: string })
    },
    () => undefined,
  )
  expect(asked).toEqual([false])
})
