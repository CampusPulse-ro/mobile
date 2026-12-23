/** Which version of a file a copy on the phone is, and which one Campus Virtual has now. */

/** A copy: the date its file had, if it was known, and when it was stored here. */
export interface Version {
  modifiedAt: string | null
  storedAt: number
}

/** A copy newer than this is opened as it is, when nothing says which version is the latest. */
const FRESH = 10 * 60_000

/**
 * Whether a copy is the version Campus Virtual has now (`modifiedAt`; unknown counts as yes). A
 * copy stored without its date (opened from search, or a link in a text) is, when the file hasn't
 * changed since.
 */
export function isCurrent(copy: Version, { modifiedAt }: { modifiedAt: string | null }): boolean {
  if (!modifiedAt) return true
  const now = Date.parse(modifiedAt)
  return copy.modifiedAt ? Date.parse(copy.modifiedAt) === now : now <= copy.storedAt
}

/** Whether to ask for the file's date first: nobody said it, and the copy has been here a while. */
export const mustAsk = (
  copy: Version,
  { modifiedAt }: { modifiedAt: string | null },
  now: number,
): boolean => !modifiedAt && now - copy.storedAt > FRESH

/**
 * Asks a file's link for one byte: whether it gives the file, and the date the file has now. A
 * link that says "not found" throws that; so does no answer within `ms`.
 */
export async function askLink(
  uri: string,
  ms = 20_000,
): Promise<{ readable: boolean; modifiedAt: string | null }> {
  const ask = new AbortController()
  const timer = setTimeout(() => ask.abort(), ms)
  try {
    const answer = await fetch(uri, { headers: { Range: 'bytes=0-0' }, signal: ask.signal })
    if (answer.status === 404 || answer.status === 410) throw new Error(`status ${answer.status}`)
    const date = Date.parse(answer.headers.get('Last-Modified') ?? '')
    return {
      readable: answer.ok,
      modifiedAt: answer.ok && !Number.isNaN(date) ? new Date(date).toISOString() : null,
    }
  } finally {
    clearTimeout(timer)
    // The answer's start is enough, whatever it goes on to send.
    ask.abort()
  }
}
