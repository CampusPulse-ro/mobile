import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'

/** The conversation on the screen now: what happens in it is seen there, not told again. */
let open: { key: string; conversationId: string | null } | null = null
export const openChat = () => open

/** Says which conversation this screen shows, while it is the one in front. */
export function useOpenChat(key: string | null, conversationId: string | null) {
  useFocusEffect(
    useCallback(() => {
      if (key === null) return
      const mine = { key, conversationId }
      open = mine
      return () => {
        if (open === mine) open = null
      }
    }, [key, conversationId]),
  )
}
