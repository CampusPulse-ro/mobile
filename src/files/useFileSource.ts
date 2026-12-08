import { onlineManager } from '@tanstack/react-query'
import { File } from 'expo-file-system'
import { useEffect, useState } from 'react'

import { ApiError, isUnreachable } from '@/api/client'
import { fileLink } from '@/campusVirtual/api'

import {
  dropScratch,
  isCurrent,
  keepFilesOn,
  keptCopy,
  place,
  tempFor,
  type FileRef,
} from './store'

/** Where a viewer reads its file from, and how far it is. */
export type FileSource =
  | { state: 'opening'; progress: number | null }
  /** Read whole, on the phone: `fromDevice` when it was here before this open. */
  | { state: 'ready'; uri: string; fromDevice: boolean }
  /** Played as it streams through a link; `renew` gets a new one when it expires. */
  | { state: 'stream'; uri: string; renew: () => Promise<string> }
  /** Not read until an action needs it (a file the app can't show). */
  | { state: 'later' }
  | { state: 'offline' }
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

/**
 * Reads a file onto the phone through a fresh signed link, with progress, and puts it in place
 * (kept, or in the scratch folder when keeping is off). A link that expired before the read
 * started (403) is minted again once.
 */
export async function fetchFile(
  ref: FileRef,
  {
    onProgress,
    signal,
    keep = keepFilesOn(),
  }: { onProgress?: (share: number | null) => void; signal?: AbortSignal; keep?: boolean } = {},
): Promise<File> {
  for (let attempt = 0; ; attempt++) {
    const url = await fileLink(ref.fileId)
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
      return place(ref, temp, keep)
    } catch (error) {
      if (temp.exists) temp.delete()
      if (attempt === 0 && downloadStatus(error) === 403 && !signal?.aborted) continue
      throw error
    }
  }
}

/** How a viewer reads its file: whole, as a stream (video, audio), or not at all (the card). */
export type ReadMode = 'whole' | 'stream' | 'none'

/**
 * A file for its viewer (`mobile-d/04` §4.1): the kept copy while it is current (or offline, when
 * it is all there is), else read through a signed link and kept. Video and audio stream from a
 * link instead, unless a copy is already here.
 */
export function useFileSource(ref: FileRef, mode: ReadMode): FileSource {
  const [attempt, setAttempt] = useState(0)
  const [source, setSource] = useState<FileSource>({ state: 'opening', progress: null })
  // The ref's fields, not the object: a parent re-render doesn't read the file again.
  const { fileId, name, mimeType, size, modifiedAt } = ref

  useEffect(() => {
    const file: FileRef = { fileId, name, mimeType, size, modifiedAt }
    const abort = new AbortController()
    let scratch = false
    const set = (next: FileSource) => {
      if (!abort.signal.aborted) setSource(next)
    }
    const retry = () => setAttempt((n) => n + 1)
    void (async () => {
      const copy = keptCopy(file.fileId)
      if (mode === 'none') {
        set(copy ? { state: 'ready', uri: copy.uri, fromDevice: true } : { state: 'later' })
        return
      }
      set({ state: 'opening', progress: null })
      const online = onlineManager.isOnline()
      if (copy && (isCurrent(copy, file) || !online)) {
        set({ state: 'ready', uri: copy.uri, fromDevice: true })
        return
      }
      if (!online) {
        set({ state: 'offline' })
        return
      }
      try {
        if (mode === 'stream') {
          const renew = () => fileLink(file.fileId)
          set({ state: 'stream', uri: await renew(), renew })
          return
        }
        const keep = keepFilesOn()
        scratch = !keep
        const read = await fetchFile(file, {
          keep,
          signal: abort.signal,
          onProgress: (progress) => set({ state: 'opening', progress }),
        })
        set({ state: 'ready', uri: read.uri, fromDevice: false })
      } catch (error) {
        if (abort.signal.aborted) return
        if (isGone(error)) set({ state: 'gone' })
        else if (isUnreachable(error) || !onlineManager.isOnline()) set({ state: 'offline' })
        else set({ state: 'failed', retry })
      }
    })()
    return () => {
      abort.abort()
      if (scratch) dropScratch(file.fileId)
    }
  }, [fileId, name, mimeType, size, modifiedAt, mode, attempt])

  return source
}
