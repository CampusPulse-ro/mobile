/**
 * How a calendar cell looks (the web's `cells.ts`, its refined design, Sebastian's pick): its
 * subject's colours resolved to concrete values (React Native has no `color-mix`). A course is
 * raised (fill, sheen, shadow); a lab, seminar or project is flat and tonal; a past class keeps a
 * hint of its colour, and the class on now shades the part already gone.
 */
import { subjectColor } from '@/components/Shape'
import { alpha, mix } from '@/design/mix'
import { classKind, type Cls } from '@/shared/timetable/model'
import { color } from '@/theme'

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

export function cellLook(tone: number, past: boolean): CellLook {
  const key = `${tone}:${past}`
  const hit = cache.get(key)
  if (hit) return hit
  const c = subjectColor(tone, 'color')
  const container = subjectColor(tone, 'container')
  const look: CellLook = past
    ? {
        fill: color.surfaceContainerHigh,
        tint: color.surfaceContainer,
        line: color.outline,
        edge: alpha(c, 0.28),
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
