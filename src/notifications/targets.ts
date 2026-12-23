import type { Href } from 'expo-router'

import { campusVirtualUrl } from '@/config'
import { targetOf } from '@/html/links'

/**
 * Where an inbox item, or the push about it, leads: the API's `conversation:<id>`,
 * `grades:<courseId>`, `discussion:<id>`, `quiz:<cmid>` or `choice:<cmid>`, or a Campus Virtual
 * address, which opens here when the app has what it names. Null when there is nothing to open.
 */
export function destinationOf(target: string | null): { href: Href } | { web: string } | null {
  if (!target) return null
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
