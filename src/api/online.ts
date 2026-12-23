import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

const subscribe = (changed: () => void) => onlineManager.subscribe(changed)

/** Whether the phone is online, as it changes. */
export const useOnline = () => useSyncExternalStore(subscribe, () => onlineManager.isOnline())
