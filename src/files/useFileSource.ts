import { onlineManager } from '@tanstack/react-query'
import { File } from 'expo-file-system'
import * as Network from 'expo-network'
import { useCallback, useEffect, useState } from 'react'

import { ApiError, isUnreachable } from '@/api/client'
import { fileLink } from '@/campusVirtual/api'

import {
  dropScratch,
  filesAccount,
  keepFilesOn,
  keptCopy,
  mobileDataUpdatesOn,
  place,
  saveCopy,
  tempFor,
  type FileRef,
  type KeptFile,
  type Where,
} from './store'
import { useWhenOnline } from './useWhenOnline'
import { askLink, isCurrent, mustAsk } from './versions'

/** A copy older than Campus Virtual's file: when each was last changed. */
export interface Older {
  copy: string | null
  now: string
}

/** Where a viewer reads its file from, and how far it is. */
export type FileSource =
  | { state: 'opening'; progress: number | null }
  /**
   * Read whole, on the phone: `fromDevice` when it was here before this open, `saved` when it is
   * saved for offline, `older` when Campus Virtual has a newer version it couldn't read now.
   */
  | { state: 'ready'; uri: string; fromDevice: boolean; saved: boolean; older: Older | null }
  /**
   * Played as it streams through a link; `renew` gets a new one when it expires. `stopped`, when
   * it can't be played: whether the file can be read (then the player can't show it); else the
   * state says why it can't.
   */
  | { state: 'stream'; uri: string; renew: () => Promise<string>; stopped: () => Promise<boolean> }
  /** Not read until an action needs it (a file the app can't show). */
  | { state: 'later' }
  | { state: 'offline'; retry: () => void }
  | { state: 'gone' }
  | { state: 'failed'; retry: () => void }

/** A file gone from Campus Virtual: the API's 404/410, or Moodle's "can't find that record". */
export function isGone(error: unknown): boolean {
  if (error instanceof ApiError) {
    const moodleError = (error.body as { moodleError?: string } | null)?.moodleError ?? ''
    return error.status === 404 || error.status === 410 || moodleError.startsWith('invalidrecord')
  }
  const status = downloadStatus(error)
  return status === 404 || status === 410
}

/** The HTTP status in expo-file-system's download error ("…status code 403…"). */
function downloadStatus(error: unknown): number | null {
  const match = /\b([45]\d\d)\b/.exec(error instanceof Error ? error.message : '')
  return match ? Number(match[1]) : null
}

/** Where a file read for viewing goes: kept, or a scratch copy when keeping is off. */
export const viewingPlace = (): Where => (keepFilesOn() ? 'kept' : 'scratch')

/**
 * Reads a file onto the phone through a fresh signed link, with progress, and puts it in place
 * (`where`: kept or scratch by the Keep setting, or saved with its course). A link that expired
 * before the read started (403) is minted again once.
 */
export async function fetchFile(
  ref: FileRef,
  {
    onProgress,
    signal,
    where = viewingPlace(),
    courseId = null,
    link = () => fileLink(ref.fileId),
  }: {
    onProgress?: (share: number | null) => void
    signal?: AbortSignal
    where?: Where
    courseId?: number | null
    /** Mints the signed link to read (by default the file's own; a preview's for its PDF). */
    link?: () => Promise<string>
  } = {},
): Promise<File> {
  const account = filesAccount()
  for (let attempt = 0; ; attempt++) {
    const url = await link()
    const temp = tempFor(ref)
    try {
      await File.downloadFileAsync(url, temp, {
        idempotent: true,
        signal,
        onProgress: ({ bytesWritten, totalBytes }) => {
          const total = totalBytes > 0 ? totalBytes : (ref.size ?? 0)
          onProgress?.(total > 0 ? Math.min(1, bytesWritten / total) : null)
        },
      })
      // Stopped, or signed out, as the last bytes came: nothing is kept.
      if (signal?.aborted || filesAccount() !== account) throw new Error('aborted')
      return place(ref, temp, where, courseId)
    } catch (error) {
      if (temp.exists) temp.delete()
      if (attempt === 0 && downloadStatus(error) === 403 && !signal?.aborted) continue
      throw error
    }
  }
}

/**
 * Saves a file for offline: the phone's own copy when it is current (a kept file moves, a scratch
 * copy the viewer has, `from`, is copied), else read now.
 */
export async function saveFile(
  ref: FileRef,
  courseId: number | null,
  {
    from,
    signal,
    onProgress,
  }: { from?: string; signal?: AbortSignal; onProgress?: (share: number | null) => void } = {},
): Promise<void> {
  if (saveCopy(ref, courseId)) return
  if (from) {
    const source = new File(from)
    if (source.exists) {
      const temp = tempFor(ref)
      source.copySync(temp)
      place(ref, temp, 'saved', courseId)
      return
    }
  }
  await fetchFile(ref, { where: 'saved', courseId, signal, onProgress })
}

/** Whether a saved file may be read again now: on Wi-Fi, or on mobile data when allowed. */
async function mayRefresh(): Promise<boolean> {
  if (mobileDataUpdatesOn()) return true
  try {
    const state = await Network.getNetworkStateAsync()
    return (
      state.type === Network.NetworkStateType.WIFI ||
      state.type === Network.NetworkStateType.ETHERNET
    )
  } catch {
    return false
  }
}

/** Longer than this, and a copy on the phone opens as it is. */
const ASK_FOR = 5_000

/**
 * A file nobody said the date of (from search, or a link in a text) with the date it has now, when
 * there is a `copy` to compare: so a copy the teacher has replaced since is read again. Without
 * an answer in time, as it was.
 */
export async function dated(ref: FileRef, copy: KeptFile | null): Promise<FileRef> {
  if (!copy || !mustAsk(copy, ref, Date.now())) return ref
  const date = async () => (await askLink(await fileLink(ref.fileId), ASK_FOR)).modifiedAt
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), ASK_FOR))
  return { ...ref, modifiedAt: await Promise.race([date().catch(() => null), late]) }
}

/** How a viewer reads its file: whole, as a stream (video, audio), or not at all (the card). */
export type ReadMode = 'whole' | 'stream' | 'none'

/**
 * A file for its viewer (`mobile-d/04` §4.1, §4.5): the phone's copy while it is current, else read
 * through a signed link and kept. A copy Campus Virtual has a newer version of is read again when
 * online (a saved one on Wi-Fi, or on mobile data when the student allows it), and stays saved;
 * otherwise, or when that read fails, the copy opens with what is newer (`older`). Video and audio
 * stream from a link instead, unless a copy is already here.
 */
export function useFileSource(ref: FileRef, mode: ReadMode): FileSource {
  const [attempt, setAttempt] = useState(0)
  const again = useCallback(() => setAttempt((n) => n + 1), [])
  const [source, setSource] = useState<FileSource>({ state: 'opening', progress: null })
  // The ref's fields, not the object: a parent re-render doesn't read the file again.
  const { fileId, name, mimeType, size, modifiedAt } = ref

  useEffect(() => {
    let file: FileRef = { fileId, name, mimeType, size, modifiedAt }
    const abort = new AbortController()
    let scratch = false
    const set = (next: FileSource) => {
      if (!abort.signal.aborted) setSource(next)
    }
    const retry = again
    /** The copy as it is, saying when Campus Virtual has a newer one. */
    const fromCopy = (copy: KeptFile) =>
      set({
        state: 'ready',
        uri: copy.uri,
        fromDevice: true,
        saved: copy.saved,
        older:
          isCurrent(copy, file) || !file.modifiedAt
            ? null
            : { copy: copy.modifiedAt, now: file.modifiedAt },
      })
    void (async () => {
      const copy = keptCopy(file.fileId)
      if (mode === 'none') {
        if (copy) fromCopy(copy)
        else set({ state: 'later' })
        return
      }
      set({ state: 'opening', progress: null })
      const online = onlineManager.isOnline()
      if (online) file = await dated(file, copy)
      if (abort.signal.aborted) return
      const failed = (error: unknown) => {
        if (isGone(error)) set({ state: 'gone' })
        else if (isUnreachable(error) || !onlineManager.isOnline()) set({ state: 'offline', retry })
        else set({ state: 'failed', retry })
      }
      if (copy && (isCurrent(copy, file) || !online || (copy.saved && !(await mayRefresh())))) {
        fromCopy(copy)
        return
      }
      if (!online) {
        set({ state: 'offline', retry })
        return
      }
      try {
        if (mode === 'stream' && !copy?.saved) {
          const renew = () => fileLink(file.fileId)
          const stopped = async () => {
            try {
              if ((await askLink(await renew())).readable) return true
              set({ state: 'failed', retry })
            } catch (error) {
              failed(error)
            }
            return false
          }
          set({ state: 'stream', uri: await renew(), renew, stopped })
          return
        }
        // A newer version of a saved file replaces it, saved; anything else is read for viewing.
        const where: Where = copy?.saved ? 'saved' : viewingPlace()
        scratch = where === 'scratch'
        const read = await fetchFile(file, {
          where,
          courseId: copy?.courseId ?? null,
          signal: abort.signal,
          onProgress: (progress) => set({ state: 'opening', progress }),
        })
        set({
          state: 'ready',
          uri: read.uri,
          fromDevice: false,
          saved: where === 'saved',
          older: null,
        })
      } catch (error) {
        if (abort.signal.aborted) return
        if (copy) fromCopy(copy)
        else failed(error)
      }
    })()
    return () => {
      abort.abort()
      if (scratch) dropScratch(file.fileId)
    }
  }, [fileId, name, mimeType, size, modifiedAt, mode, attempt, again])

  useWhenOnline(source.state === 'offline', again)

  return source
}
