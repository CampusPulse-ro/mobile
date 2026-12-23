import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { apiBase } from '@/config'

/**
 * Short-lived links to Campus Virtual files, by file id: for the pictures a screen shows itself (in
 * a text, a person's photo). One request for all of them. Never kept on the phone (their key isn't
 * one the offline copy stores); the pictures are, by the image cache.
 */
export function useFileLinks(fileIds: readonly string[]): ReadonlyMap<string, string> {
  const ids = [...new Set(fileIds)].sort().slice(0, 100)
  const query = useQuery({
    queryKey: ['fileLinks', ids],
    enabled: ids.length > 0,
    queryFn: async ({ signal }) => {
      const answer = unwrap(
        await api.POST('/me/campus-virtual/files/links', { body: { fileIds: ids }, signal }),
      )
      return answer.links.map((link) => [link.fileId, `${apiBase}${link.url}`] as const)
    },
    staleTime: 4 * 60_000,
    gcTime: 4 * 60_000,
  })
  return new Map(query.data ?? [])
}
