import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'

import { dismissAbout } from '@/push'

import { markAboutRead } from './api'

/**
 * The student looks at `target` (`conversation:7`, `discussion:13`) on this screen: the
 * notifications shown about it go, and its items in the inbox are read.
 */
export function useSeen(target: string | null) {
  useFocusEffect(
    useCallback(() => {
      if (target === null) return
      void dismissAbout(target)
      void markAboutRead(target).catch(() => undefined)
    }, [target]),
  )
}
