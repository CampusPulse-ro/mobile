/** Signing out, and a session that ends by itself: what goes, what stays, and for whom. */
import { onlineManager } from '@tanstack/react-query'
import { beforeEach, describe, expect, mock, test } from 'bun:test'

import { pass, resetTime, settle } from '../clock'

const secure = new Map<string, string>()
const notes = new Map<string, string>()
/** What the server answers, by path; `null`: no answer. */
let answers: Record<
  string,
  (body: { refreshToken: string }) => { status: number; data?: unknown; error?: unknown } | null
>
const asked: string[] = []
let readable = true

mock.module('expo-secure-store', () => ({
  getItemAsync: async (key: string) => {
    if (!readable) throw new Error('Keystore')
    return secure.get(key) ?? null
  },
  setItemAsync: async (key: string, value: string) => void secure.set(key, value),
  deleteItemAsync: async (key: string) => void secure.delete(key),
}))
mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => notes.get(key) ?? null,
    setItem: async (key: string, value: string) => void notes.set(key, value),
    removeItem: async (key: string) => void notes.delete(key),
  },
}))
/** The profile the phone has stored, from an app before this one. */
let profile: { id: string } | null = null
mock.module('@/api/cacheStore', () => ({
  readStoredUnder: async () => (profile ? [{ data: profile }] : []),
}))
mock.module('@/auth/legacy', () => ({
  readMicrosoftRefreshToken: async () => null,
  saveMicrosoftRefreshToken: async () => undefined,
  clearMicrosoftRefreshToken: async () => undefined,
}))
mock.module('@/auth/microsoft', () => ({
  isRefusedByMicrosoft: () => false,
  refreshMicrosoft: async () => null,
}))
mock.module('@/auth/personalEmail', () => ({ offerPersonalEmail: () => undefined }))
mock.module('@/campusVirtual/legacyToken', () => ({ forgetLegacyToken: async () => undefined }))
// Copied before it is replaced: the replacement can't load the module it stands for.
const http = { ...(await import('../../src/api/http')) }
mock.module('@/api/http', () => ({
  ...http,
  plainApi: {
    POST: async (path: string, { body }: { body: { refreshToken: string } }) => {
      asked.push(`${path} ${body.refreshToken}`)
      const answer = answers[path]?.(body)
      if (!answer) throw new TypeError('Network request failed')
      return { ...answer, response: new Response(null, { status: answer.status }) }
    },
  },
}))

// Another test file stands something in for it, for the whole run: this is the real one.
const session = (await import(
  '../../src/auth/session?real' as string
)) as typeof import('../../src/auth/session')
const { workOwner } = await import('../../src/auth/workOwner')

const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '')
const tokens = (student: string, n = 1) =>
  ({
    accessToken: `h.${encode({ sub: student, iat: 0, exp: 900 })}.s`,
    refreshToken: `${student}-${n}`,
    accessTokenExpiresAt: '',
    isNew: false,
  }) as never

let forgotten = 0
session.forgetStudentWith(async () => void forgotten++)
let ended = 0
session.onSessionEnd(() => void ended++)

beforeEach(async () => {
  resetTime()
  answers = { '/auth/sign-out': () => ({ status: 204 }), '/auth/refresh': () => ({ status: 401 }) }
  readable = true
  profile = null
  await session.signOut()
  await settle()
  secure.clear()
  notes.clear()
  asked.length = forgotten = ended = 0
})

describe('signing out', () => {
  test('is done at once, and nothing left is theirs', async () => {
    await session.beginSession(tokens('ana'))
    await session.signOut()
    expect(await workOwner()).toBe(null)
    expect(ended).toBe(1)
    await settle()
    expect(asked).toEqual(['/auth/sign-out ana-1'])
    expect(secure.size).toBe(0)
  })

  test('without a connection: the server hears of it later, once', async () => {
    await session.beginSession(tokens('ana'))
    answers['/auth/sign-out'] = () => null
    await session.signOut()
    await settle()
    expect(secure.size).toBe(1)
    answers['/auth/sign-out'] = () => ({ status: 204 })
    // The app is opened again, and then the connection comes back too.
    await session.loadSession()
    await settle()
    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await settle()
    expect(asked).toEqual(['/auth/sign-out ana-1', '/auth/sign-out ana-1'])
    expect(secure.size).toBe(0)
  })
})

test('ended by the student on another device: as if they had signed out here', async () => {
  await session.beginSession(tokens('ana'))
  answers['/auth/refresh'] = () => ({ status: 401, error: { type: 'session-ended' } })
  ended = 0
  await pass(14 * 60_000)
  expect(await session.getAccessToken()).toBe(null)
  await settle()
  expect(await workOwner()).toBe(null)
  expect(ended).toBe(1)
  // The server knows.
  expect(asked).toEqual(['/auth/refresh ana-1'])
  expect(secure.size).toBe(0)
})

describe('a session that ends by itself', () => {
  /** Ana's session is refused at its next refresh. */
  const expire = async () => {
    await session.beginSession(tokens('ana'))
    forgotten = 0
    await pass(14 * 60_000)
    expect(await session.getAccessToken()).toBe(null)
    await settle()
  }

  test('keeps what she had not sent, and she finds it', async () => {
    await expire()
    expect(await workOwner()).toBe('ana')
    expect(asked.includes('/auth/sign-out ana-1')).toBe(false)
    await session.beginSession(tokens('ana', 2))
    expect(forgotten).toBe(0)
  })

  test('also right after the update that brought this: the profile says whose it is', async () => {
    secure.set('auth.session.refreshToken', 'ana-0')
    profile = { id: 'ana' }
    await session.loadSession()
    await settle()
    expect(await workOwner()).toBe('ana')
  })

  test('someone else signing in removes it first', async () => {
    await expire()
    await session.beginSession(tokens('dan'))
    expect(forgotten).toBe(1)
    expect(await workOwner()).toBe('dan')
  })

  test('after a month it is nobody’s', async () => {
    await expire()
    await pass(31 * 24 * 60 * 60_000)
    expect(await workOwner()).toBe(null)
  })
})

describe('at start', () => {
  test('a phone that cannot be read is asked again, and finds the session', async () => {
    await session.beginSession(tokens('ana'))
    answers['/auth/refresh'] = () => ({ status: 200, data: tokens('ana', 2) })
    readable = false
    void session.loadSession()
    await pass(500)
    readable = true
    await pass(2000)
    expect(await session.getAccessToken()).toBe(
      (tokens('ana') as { accessToken: string }).accessToken,
    )
    expect([forgotten, await workOwner()]).toEqual([1, 'ana'])
  })
})
