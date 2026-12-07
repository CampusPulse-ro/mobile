/**
 * How a calendar cell looks (the web's `cells.ts`): its subject's colours resolved to concrete
 * values (React Native has no `color-mix`), and which design it uses. A course is raised (fill,
 * sheen, shadow); a lab, seminar or project is flat and tonal.
 */
import { subjectColor } from '@/components/Shape'
import { alpha, mix } from '@/design/mix'
import { classKind, type Cls } from '@/shared/timetable/model'
import { color } from '@/theme'

/**
 * `plus`: D's raised cell refined (the web's default): a past class keeps a hint of its colour,
 * the class on now shades the part already gone. `d`: prototype D's cell as it was.
 */
export type CellVariant = 'plus' | 'd'

export const cellKind = (c: Cls) => (classKind(c) === 'course' ? 'course' : 'activity')

export interface CellLook {
  fill: string
  tint: string
  line: string
  edge: string
  sheen: string
  ink: string
}

const cache = new Map<string, CellLook>()

export function cellLook(tone: number, past: boolean, variant: CellVariant): CellLook {
  const key = `${tone}:${past}:${variant}`
  const hit = cache.get(key)
  if (hit) return hit
  const c = subjectColor(tone, 'color')
  const container = subjectColor(tone, 'container')
  const look: CellLook = past
    ? {
        fill: color.surfaceContainerHigh,
        tint: color.surfaceContainer,
        line: color.outline,
        edge: variant === 'plus' ? alpha(c, 0.28) : color.outlineVariant,
        sheen: 'transparent',
        ink: color.onSurfaceVariant,
      }
    : {
        fill: container,
        tint: mix(container, color.surface, 0.42),
        line: c,
        edge: alpha(c, 0.5),
        sheen: alpha(subjectColor(tone, 'onContainer'), 0.1),
        ink: subjectColor(tone, 'onContainer'),
      }
  cache.set(key, look)
  return look
}
