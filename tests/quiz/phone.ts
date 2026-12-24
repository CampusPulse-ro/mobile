/** The phone, as far as a quiz attempt needs it: its storage, the app's state, its steady clock. */
import { mock } from 'bun:test'

/** `restart` in the tests keeps it. */
export const storage = new Map<string, string>()

type Listener = (state: string) => void
const listeners = new Set<Listener>()
export const appState = (state: 'active' | 'background') => {
  for (const listener of [...listeners]) listener(state)
}

mock.module('react-native', () => ({
  Linking: {},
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
mock.module('@/api/client', () => import('@/api/http'))
mock.module('@/api/queryClient', () => ({
  showStored: async () => undefined,
  queryClient: { invalidateQueries: async () => undefined, setQueryData: () => undefined },
}))
mock.module('@/quiz/api', () => ({
  quizKey: (cmid: number) => ['quiz', cmid],
  takenHere: (quiz: { attemptMode: string; attemptEnds?: boolean }) =>
    quiz.attemptMode === 'inApp' && quiz.attemptEnds === true,
}))
mock.module('@/quiz/attempt/api', () => import('./server'))
