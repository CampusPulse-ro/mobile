/** Linking UPT with a code from the account's email: when it is asked for, and what it is worth. */
import { beforeEach, expect, mock, test } from 'bun:test'

import * as http from '../../src/api/http'

const steps: string[] = []
/** What Microsoft's page gives, one after the other; null: closed. */
let pages: (string | null)[] = []
let answers: { status: number; data?: unknown; error?: unknown }[] = []

mock.module('@/auth/microsoft', () => ({
  // What the session's tests take from it: a stand-in stays for the whole run.
  isRefusedByMicrosoft: () => false,
  refreshMicrosoft: async () => null,
  microsoftAccessToken: async () => {
    steps.push('page')
    return pages.shift() ?? null
  },
}))
mock.module('@/i18n', () => ({ currentLanguage: () => 'ro' }))
mock.module('@/api/client', () => ({
  ...http,
  api: {
    POST: async (path: string, { body }: { body: Record<string, string> }) => {
      const what = path.replace('/me/identities/upt-microsoft', '') || '/'
      steps.push(`${what} ${Object.values(body).join(' ')}`)
      const { status, data, error } = answers.shift()!
      return { data, error, response: new Response(null, { status }) }
    },
  },
}))
const { link, linkWithCode, sendLinkCode } = await import('../../src/auth/linkUpt')

const me = { id: 'me', uptLinked: true }
const ok = { status: 200, data: me }
const no = (status: number, type: string, more = {}) => ({ status, error: { type, ...more } })
const required = no(409, 'link-code-required', { emailHint: 's***@gmail.com' })
const sent = {
  status: 202,
  data: { expiresInSeconds: 600, resendAfterSeconds: 60, emailHint: 's***@gmail.com' },
}
const kindOf = (work: Promise<unknown>) => work.catch((error: unknown) => http.problemType(error))

beforeEach(() => {
  steps.length = 0
  pages = []
  answers = []
})

test('right after signing in with an email code it links at once', async () => {
  pages = ['ms1']
  answers = [ok]
  expect(await link()).toEqual(me as never)
  expect(steps).toEqual(['page', '/ ms1'])
})

test('later it takes a code, and the page of before is enough', async () => {
  pages = ['ms1']
  answers = [required, sent, no(400, 'invalid-code'), ok]
  expect(await link()).toEqual({ codeTo: 's***@gmail.com' })
  expect(await sendLinkCode()).toEqual(sent.data as never)
  expect(await kindOf(linkWithCode('111111'))).toBe('invalid-code')
  expect(await linkWithCode('123456')).toEqual(me as never)
  expect(steps).toEqual([
    'page',
    '/ ms1',
    '/link/start ro',
    '/link/verify ms1 111111',
    '/link/verify ms1 123456',
  ])
})

test("Microsoft's answer has run out meanwhile: its page once more, with the same code", async () => {
  pages = ['ms1', 'ms2']
  answers = [required, no(422, 'microsoft-token-invalid'), ok]
  await link()
  expect(await linkWithCode('123456')).toEqual(me as never)
  expect(steps.slice(2)).toEqual(['/link/verify ms1 123456', 'page', '/link/verify ms2 123456'])
})

test('that page closed: nothing is linked, and the next try opens it again', async () => {
  pages = ['ms1', null, 'ms3']
  answers = [required, no(422, 'microsoft-token-invalid'), ok]
  await link()
  expect(await linkWithCode('123456')).toBeNull()
  expect(await linkWithCode('123456')).toEqual(me as never)
  expect(steps.at(-1)).toBe('/link/verify ms3 123456')
})

test('refused twice: said, not asked for ever', async () => {
  pages = ['ms1', 'ms2', 'ms3']
  answers = [required, no(422, 'microsoft-token-invalid'), no(422, 'microsoft-token-invalid')]
  await link()
  expect(await kindOf(linkWithCode('123456'))).toBe('microsoft-token-invalid')
  expect(steps.filter((step) => step === 'page').length).toBe(2)
})

test('no code needed after all: it links with the page of before', async () => {
  pages = ['ms1']
  answers = [required, no(409, 'link-code-not-needed'), ok]
  await link()
  expect(await sendLinkCode()).toEqual(me as never)
  expect(steps.at(-1)).toBe('/ ms1')
})

test('another refusal stays one', async () => {
  pages = ['ms1']
  answers = [no(409, 'identity-in-use')]
  expect(await kindOf(link())).toBe('identity-in-use')
})
