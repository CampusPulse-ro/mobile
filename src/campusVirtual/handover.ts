/**
 * The one-time hand-over of a token a 0.1.x version left on the phone (mobile #75's rules, now
 * ending with the phone forgetting it): when the app opens signed in, and again once UPT gets
 * linked. The token goes to `PUT /me/campus-virtual` only when the account has UPT linked and the
 * server has no connection of its own; then it is deleted, whatever the server answered, except
 * when the server couldn't be asked (it is tried again next time).
 */
import { api, ApiError, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'

import { connectWithToken, statusKey, type CampusVirtualStatus } from './api'
import { forgetLegacyToken, legacyToken } from './legacyToken'

let running: Promise<void> | null = null

export function handOverLegacyToken(uptLinked: boolean): Promise<void> {
  running ??= (async () => {
    try {
      const token = await legacyToken()
      if (!token) return
      // Without UPT the server can't take it (`campus-virtual-needs-upt`): keep it until then.
      if (!uptLinked) return
      const status = await queryClient.fetchQuery({
        queryKey: statusKey,
        queryFn: async () => unwrap(await api.GET('/me/campus-virtual')),
      })
      if (!status.connected) {
        try {
          queryClient.setQueryData<CampusVirtualStatus>(statusKey, await connectWithToken(token))
        } catch (error) {
          // No answer (offline, the server down): try again next time. A refusal (another
          // account, an expired token) won't change: the student connects again instead.
          if (!(error instanceof ApiError)) return
        }
      }
      await forgetLegacyToken()
    } catch {
      // Reading the status failed: try again next time.
    } finally {
      running = null
    }
  })()
  return running
}
