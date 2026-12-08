import type { useRouter } from 'expo-router'

import type { Deadline } from '@/campusVirtual/api'
import { openLink } from '@/components/openLink'

/**
 * A Campus Virtual deadline opens its activity screen (everything about it, not a Deadlines-only
 * detail); one that names no activity (a course or calendar event) opens on Campus Virtual.
 */
export function openCampusVirtualDeadline(
  router: ReturnType<typeof useRouter>,
  deadline: Deadline,
): void {
  if (deadline.cmid !== null) {
    router.push({ pathname: '/activity/[cmid]', params: { cmid: String(deadline.cmid) } })
  } else if (deadline.url) {
    openLink(deadline.url)
  }
}
