import type { Href } from 'expo-router'

import { campusVirtualUrl } from '@/config'
import { targetOf } from '@/html/links'
import { fetchSettings, knownSettings } from '@/timetable/api'
import { stepFor, stepHref } from '@/timetable/semesters'

/**
 * Where an inbox item, or the push about it, leads: the API's `conversation:<id>`,
 * `grades:<courseId>`, `discussion:<id>`, `quiz:<cmid>`, `choice:<cmid>`, `connect` (Campus
 * Virtual's access has ended), `group` or `subjects` (what a semester's timetable needs: `stepNow`
 * says where), or a Campus Virtual address, which opens here when the app has what it names. Null when there is nothing to open, and for what this version doesn't know yet: a push
 * opens the inbox then.
 */
export function destinationOf(
  target: string | null,
): { href: Href } | { web: string } | { step: 'group' | 'subjects' } | null {
  if (!target) return null
  if (target === 'group' || target === 'subjects') return { step: target }
  if (target === 'connect')
    return { href: { pathname: '/profile', params: { at: 'campusVirtual' } } }
  const [, kind, id] =
    /^(conversation|grades|discussion|quiz|choice):(\d{1,12})$/.exec(target) ?? []
  switch (kind) {
    case 'conversation':
      return { href: { pathname: '/conversation/[id]', params: { id } } }
    case 'grades':
      return {
        href: {
          pathname: '/courses/[courseId]',
          params: { courseId: id, view: 'grades', n: String(Date.now()) },
        },
      }
    case 'discussion':
      return { href: { pathname: '/discussion/[id]', params: { id } } }
    case 'quiz':
    case 'choice':
      return { href: { pathname: '/activity/[cmid]', params: { cmid: id } } }
  }
  if (target.startsWith(`${campusVirtualUrl}/message/`)) return { href: '/messages' }
  const link = targetOf(target)
  switch (link?.kind) {
    case 'discussion':
      return { href: { pathname: '/discussion/[id]', params: { id: String(link.id) } } }
    case 'activity':
      return { href: { pathname: '/activity/[cmid]', params: { cmid: String(link.cmid) } } }
    case 'course':
      return {
        href: { pathname: '/courses/[courseId]', params: { courseId: String(link.id) } },
      }
    case 'web':
      return { web: link.url }
    default:
      return null
  }
}

/**
 * The setup's step for a notification about a group or the subjects: of the semester that needs it.
 * The settings read before may not know of it yet, so then they are read again.
 */
export async function stepNow(step: 'group' | 'subjects'): Promise<Href> {
  const known = stepFor(step, knownSettings())
  if (known) return known
  const now = await fetchSettings().catch(() => undefined)
  return stepFor(step, now) ?? stepHref(step, null)
}
