import { useQuery } from '@tanstack/react-query'
import * as Notifications from 'expo-notifications'
import { useState } from 'react'
import { Linking } from 'react-native'

import { queryClient } from '@/api/queryClient'

import { registerForPush } from './index'

const KEY = ['push', 'permission'] as const

/**
 * Whether this phone shows the app's notifications: `ask` while Android's question can still be
 * asked, `blocked` once it can't (refused for good, or turned off in Android's settings). Read again
 * when the app comes back, since that is where it changes.
 */
export function usePushPermission() {
  const query = useQuery({
    queryKey: KEY,
    staleTime: 0,
    queryFn: async (): Promise<'granted' | 'ask' | 'blocked'> => {
      const { granted, canAskAgain } = await Notifications.getPermissionsAsync()
      return granted ? 'granted' : canAskAgain ? 'ask' : 'blocked'
    },
  })
  return query.data
}

/** Turns notifications on: Android's question, or its settings when it can't be asked any more. */
export function useTurnOn() {
  const [busy, setBusy] = useState(false)
  const permission = usePushPermission()
  const turnOn = async () => {
    if (permission === 'blocked') {
      void Linking.openSettings()
      return
    }
    setBusy(true)
    await registerForPush({ ask: true }).catch(() => undefined)
    await queryClient.invalidateQueries({ queryKey: KEY })
    setBusy(false)
  }
  return { permission, turnOn: () => void turnOn(), busy }
}

/** After another place asked (class reminders). */
export const permissionChanged = () => queryClient.invalidateQueries({ queryKey: KEY })
