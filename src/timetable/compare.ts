import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSyncExternalStore } from 'react'

import { previewBuild } from '@/config'
import type { CalendarTransition } from '@/tabs/transition'

import type { CellVariant } from './cells'

/**
 * Temporary switches for comparing two designs, as the web's `compare.ts` (`?transition=`,
 * `?cells=`), until Sebastian picks one (then the other goes, with this file): the Today → Week
 * transition (the whole calendar grows out of today's column, or today's rows fly into their
 * cells) and the calendar cell (refined, or D's own). Set in Profile → Design options, which only
 * preview builds show; production builds always use the defaults.
 */
export interface DesignOptions {
  transition: CalendarTransition
  cells: CellVariant
}

const KEY = 'campuspulse.designOptions'
const DEFAULTS: DesignOptions = { transition: 'calendar', cells: 'plus' }

/** Preview builds (against stage) and development show Design options. */
export const designOptionsAvailable = previewBuild

let current: DesignOptions = DEFAULTS
const listeners = new Set<() => void>()

if (designOptionsAvailable) {
  void AsyncStorage.getItem(KEY)
    .then((text) => {
      if (!text) return
      const saved = JSON.parse(text) as Partial<DesignOptions>
      current = {
        transition: saved.transition === 'cells' ? 'cells' : 'calendar',
        cells: saved.cells === 'd' ? 'd' : 'plus',
      }
      for (const l of listeners) l()
    })
    .catch(() => undefined)
}

export function getDesignOptions(): DesignOptions {
  return current
}

export function setDesignOptions(next: Partial<DesignOptions>) {
  current = { ...current, ...next }
  for (const l of listeners) l()
  void AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => undefined)
}

export function useDesignOptions(): DesignOptions {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => current,
    () => current,
  )
}
