import { useEffect } from 'react'

import { useMe } from '@/auth/account'

import { handOverLegacyToken } from './handover'

/**
 * Signed in: a Campus Virtual token a 0.1.x version left on the phone goes to the API once and is
 * deleted (`handover.ts`). Runs when the app opens signed in, and again once UPT is linked.
 */
export function useServerSync() {
  const me = useMe()
  const signedIn = me.data !== undefined
  const uptLinked = me.data?.uptLinked ?? false
  useEffect(() => {
    if (signedIn) void handOverLegacyToken(uptLinked)
  }, [signedIn, uptLinked])
}
