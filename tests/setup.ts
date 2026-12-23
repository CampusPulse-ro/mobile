/**
 * The app's logic without React Native: what it needs from the phone is a few lines here, and
 * Campus Virtual (behind our API) is a small server in memory per part (`assign/server.ts`).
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

// The real errors; not the client, which brings the session and the phone's key store with it.
mock.module('@/api/client', () => import('@/api/http'))
mock.module('@/api/queryClient', () => ({
  queryClient: { invalidateQueries: async () => undefined, setQueryData: () => undefined },
  showStored: async () => undefined,
}))
