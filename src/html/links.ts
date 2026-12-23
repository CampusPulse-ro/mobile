import { useRouter } from 'expo-router'
import { Linking } from 'react-native'

import { openLink } from '@/components/openLink'
import { campusVirtualUrl } from '@/config'
import { useOpenFile } from '@/files/open'

/** Where the API points HTML at a Campus Virtual file: its proxy, which needs our token. */
const PROXY = /\/me\/campus-virtual\/files\/([0-9a-f-]{36})/i

/** The file an address in Campus Virtual's HTML stands for, or null for any other address. */
export const fileIdIn = (address: string | undefined): string | null =>
  (address && PROXY.exec(address)?.[1]?.toLowerCase()) || null

export type LinkTarget =
  | { kind: 'file'; fileId: string }
  | { kind: 'activity'; cmid: number }
  | { kind: 'discussion'; id: number }
  | { kind: 'course'; id: number }
  | { kind: 'web' | 'app'; url: string }

/**
 * What a link in Campus Virtual's HTML leads to: a file, one of its pages the app has itself (an
 * activity, a discussion, a course), a web page, or an address another app opens (mail, phone).
 * Anything else (`javascript:`, a relative path) leads nowhere.
 */
export function targetOf(href: string): LinkTarget | null {
  const fileId = fileIdIn(href)
  if (fileId) return { kind: 'file', fileId }
  if (/^(mailto|tel):/i.test(href)) return { kind: 'app', url: href }
  if (!/^https?:\/\//i.test(href)) return null
  if (href.toLowerCase().startsWith(campusVirtualUrl.toLowerCase())) {
    const path = href.slice(campusVirtualUrl.length)
    const id = Number(/[?&]id=(\d+)/.exec(path)?.[1])
    const discussion = Number(/^\/mod\/forum\/discuss\.php\?(?:.*&)?d=(\d+)/.exec(path)?.[1])
    if (discussion) return { kind: 'discussion', id: discussion }
    if (id && /^\/mod\/[a-z0-9_]+\/view\.php/.test(path)) return { kind: 'activity', cmid: id }
    if (id && path.startsWith('/course/view.php')) return { kind: 'course', id }
  }
  return { kind: 'web', url: href }
}

/** Opens a link of Campus Virtual's HTML where it belongs: in the app when the app has it. */
export function useOpenTarget() {
  const router = useRouter()
  const openFile = useOpenFile()
  return (target: LinkTarget, text: string, courseId?: number | null) => {
    switch (target.kind) {
      case 'file':
        // Named by its link's text: the address only has its id.
        openFile(
          {
            fileId: target.fileId,
            name: text.trim(),
            mimeType: null,
            size: null,
            modifiedAt: null,
          },
          null,
          courseId,
        )
        break
      case 'activity':
        router.push({ pathname: '/activity/[cmid]', params: { cmid: String(target.cmid) } })
        break
      case 'discussion':
        router.push({ pathname: '/discussion/[id]', params: { id: String(target.id) } })
        break
      case 'course':
        router.navigate({
          pathname: '/courses/[courseId]',
          params: { courseId: String(target.id) },
        })
        break
      case 'web':
        openLink(target.url)
        break
      case 'app':
        void Linking.openURL(target.url).catch(() => undefined)
    }
  }
}
