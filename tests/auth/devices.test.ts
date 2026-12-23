import { beforeEach, expect, mock, test } from 'bun:test'

import { ApiError } from '../../src/api/http'
import * as http from '../../src/api/http'

const steps: string[] = []
let token = 'old'
let answer: () => { status: number; data?: unknown; error?: unknown }

mock.module('@/push', () => ({
  registerForPush: async () => {
    steps.push('push')
    throw new Error('no permission')
  },
}))
mock.module('@/auth/session', () => ({
  getAccessToken: async () => token,
  accessTokenAfterUnauthorized: async (sent: string) => {
    steps.push(`renew ${sent}`)
    return (token = 'new')
  },
}))
mock.module('@/api/client', () => ({
  ...http,
  api: {
    POST: async (path: string) => {
      steps.push(`${path} ${token}`)
      const { status, data, error } = answer()
      return { data, error, response: new Response(null, { status }) }
    },
  },
}))
const { signOutOthers } = await import('../../src/auth/devices')

beforeEach(() => {
  steps.length = 0
  token = 'old'
})

test('says how many, and registers this phone for push again', async () => {
  answer = () => ({ status: 200, data: { signedOut: 2 } })
  expect(await signOutOthers()).toBe(2)
  expect(steps).toEqual(['/me/sessions/sign-out-others old', 'push'])
})

test('a token that names no session is renewed once, unseen', async () => {
  answer = () =>
    token === 'old'
      ? { status: 409, error: { type: 'session-unknown' } }
      : { status: 200, data: { signedOut: 0 } }
  expect(await signOutOthers()).toBe(0)
  expect(steps).toEqual([
    '/me/sessions/sign-out-others old',
    'renew old',
    '/me/sessions/sign-out-others new',
    'push',
  ])
})

test('a failure is a failure', async () => {
  answer = () => ({ status: 503, error: null })
  const failed = await signOutOthers().catch((error: unknown) => error instanceof ApiError)
  expect(failed).toBe(true)
})
