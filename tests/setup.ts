/**
 * The app's logic without React Native: what it needs from the phone is a few lines here, and
 * Campus Virtual (behind our API) is `quiz/server.ts`.
 */
import { mock } from 'bun:test'

import { installClock } from './clock'

installClock()
// Nothing is there, and nothing asks it.
process.env.EXPO_PUBLIC_API_BASE = 'http://127.0.0.1:1'
Object.assign(globalThis, { __DEV__: false })
// The app's engine (Hermes) doesn't have these; Bun does.
for (const missing of ['toSorted', 'toReversed', 'toSpliced', 'with'])
  delete (Array.prototype as unknown as Record<string, unknown>)[missing]

/** The phone's storage; `restart` in the tests keeps it. */
export const storage = new Map<string, string>()

type Listener = (state: string) => void
const listeners = new Set<Listener>()
export const appState = (state: 'active' | 'background') => {
  for (const listener of [...listeners]) listener(state)
}

mock.module('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_: string, listener: Listener) => {
      listeners.add(listener)
      return { remove: () => listeners.delete(listener) }
    },
  },
}))
mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.set(key, value),
    removeItem: async (key: string) => void storage.delete(key),
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (keys: string[]) => keys.forEach((key) => storage.delete(key)),
  },
}))

const src = (path: string) => new URL(`../src/${path}`, import.meta.url).pathname
// The real errors; not the client, which brings the session and the phone's key store with it.
mock.module(src('api/client.ts'), () => import('../src/api/http'))
mock.module(src('api/queryClient.ts'), () => ({
  queryClient: { invalidateQueries: async () => undefined, setQueryData: () => undefined },
}))
mock.module(src('quiz/api.ts'), () => ({ quizKey: (cmid: number) => ['quiz', cmid] }))
mock.module(src('quiz/attempt/api.ts'), () => import('./quiz/server'))
