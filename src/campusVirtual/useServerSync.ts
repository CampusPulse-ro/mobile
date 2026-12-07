import { useEffect } from 'react'

import { useMe } from '@/auth/account'

import { syncWithServer } from './serverApi'

/**
 * Hands a Campus Virtual token that was already on the phone to CampusPulse's server, once per
 * account and token (`serverApi.ts` `syncWithServer`): when the app opens signed in, and again
 * when UPT gets linked (the server refuses it without UPT). Used by the tabs' layout, so it runs
 * whichever screen the student opens.
 */
export function useServerSync() {
  const me = useMe()
  const userId = me.data?.id ?? null
  const uptLinked = me.data?.uptLinked ?? false
  useEffect(() => {
    if (userId !== null) void syncWithServer(userId, uptLinked)
  }, [userId, uptLinked])
}
