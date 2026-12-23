import { onlineManager } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { api, ApiError, isUnreachable, unwrap } from '@/api/client'
import type { components } from '@/api/schema'
import { apiBase } from '@/config'

import { dropScratch, keptCopy, previewIdOf, type FileRef } from './store'
import { dated, fetchFile, viewingPlace } from './useFileSource'
import { useWhenOnline } from './useWhenOnline'
import { isCurrent } from './versions'

export type ConversionStatus = components['schemas']['DocumentConversionStatus']

/** Where a preview ended without a PDF, and why (the problem's `reason`). */
export interface ConversionEnd {
  state: 'failed' | 'unsupported' | 'unavailable' | 'limit'
  reason: string | null
}

/** The converter's answers that end a wait (`conversion-*` problems, api #98). */
export function conversionEndOf(error: unknown): ConversionEnd | null {
  if (!(error instanceof ApiError)) return null
  const reason = (error.body as { reason?: string } | null)?.reason ?? null
  switch (error.type) {
    case 'conversion-unsupported':
      return { state: 'unsupported', reason }
    case 'conversion-failed':
      return { state: 'failed', reason }
    case 'conversion-unavailable':
      return { state: 'unavailable', reason }
    case 'conversion-limit':
      return { state: 'limit', reason }
    default:
      return null
  }
}

/**
 * Asks for a course file's PDF preview (`POST …/files/{fileId}/preview`, idempotent): ready at once
 * when it was converted before (for anyone), else queued or converting, with when to ask again.
 */
async function requestPreview(
  fileId: string,
): Promise<{ status: ConversionStatus; retryMs: number }> {
  const result = await api.POST('/me/campus-virtual/files/{fileId}/preview', {
    params: { path: { fileId } },
  })
  const seconds = Number(result.response.headers.get('Retry-After'))
  return {
    status: unwrap(result),
    retryMs: Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 10) * 1000 : 2000,
  }
}

/** A link to a ready preview that works without our token for a few minutes. */
async function previewLink(fileId: string): Promise<string> {
  const link = unwrap(
    await api.POST('/me/campus-virtual/files/{fileId}/preview/link', {
      params: { path: { fileId } },
    }),
  )
  return `${apiBase}${link.url}`
}

/** The PDF's own ref: the original's name with `.pdf`, current while the original's date is. */
export function previewRefOf(file: FileRef): FileRef {
  const dot = file.name.lastIndexOf('.')
  return {
    fileId: previewIdOf(file.fileId),
    name: `${dot > 0 ? file.name.slice(0, dot) : file.name}.pdf`,
    mimeType: 'application/pdf',
    size: null,
    modifiedAt: file.modifiedAt,
  }
}

/** An office file's preview, as the viewer shows it. */
export type PreviewSource =
  | { state: 'idle' }
  | { state: 'waiting'; status: ConversionStatus | null; slow: boolean }
  | { state: 'ready'; uri: string; fromDevice: boolean }
  | { state: 'ended'; end: ConversionEnd }
  | { state: 'offline'; retry: () => void }
  | { state: 'failed'; retry: () => void }

/** After this long waiting, the student is told it's taking longer than usual. */
const SLOW_MS = 20_000

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve()
    })
  })

/**
 * An office file as a PDF (`mobile-d/04` §4.3, the web's `usePreview`): the phone's copy of its
 * preview while current (or offline), else the API's converter: asked, waited on at its pace
 * (`Retry-After`, the place in the queue, "taking longer" after 20 s), then read through a preview
 * link and kept beside the original (saved with it when the original is saved).
 */
export function usePreview(file: FileRef, enabled: boolean): PreviewSource {
  const [attempt, setAttempt] = useState(0)
  const again = useCallback(() => setAttempt((n) => n + 1), [])
  const [source, setSource] = useState<PreviewSource>({ state: 'idle' })
  const { fileId, name, mimeType, size, modifiedAt } = file

  useEffect(() => {
    if (!enabled) return
    const original: FileRef = { fileId, name, mimeType, size, modifiedAt }
    let ref = previewRefOf(original)
    const abort = new AbortController()
    let scratch = false
    const set = (next: PreviewSource) => {
      if (!abort.signal.aborted) setSource(next)
    }
    const retry = again
    void (async () => {
      const copy = keptCopy(ref.fileId)
      const online = onlineManager.isOnline()
      // The PDF is as new as its original.
      if (online) ref = previewRefOf(await dated(original, copy))
      if (abort.signal.aborted) return
      if (copy && (isCurrent(copy, ref) || !online)) {
        set({ state: 'ready', uri: copy.uri, fromDevice: true })
        return
      }
      if (!online) {
        set({ state: 'offline', retry })
        return
      }
      const started = Date.now()
      set({ state: 'waiting', status: null, slow: false })
      try {
        for (;;) {
          const { status, retryMs } = await requestPreview(fileId)
          if (abort.signal.aborted) return
          if (status.state === 'ready') break
          if (
            status.state === 'failed' ||
            status.state === 'unsupported' ||
            status.state === 'unavailable'
          ) {
            set({ state: 'ended', end: { state: status.state, reason: null } })
            return
          }
          set({ state: 'waiting', status, slow: Date.now() - started > SLOW_MS })
          await sleep(retryMs, abort.signal)
          if (abort.signal.aborted) return
        }
        // Saved with the original when it is saved; else kept (or scratch) as any opened file.
        const orig = keptCopy(fileId, { open: false })
        const where = orig?.saved ? 'saved' : viewingPlace()
        scratch = where === 'scratch'
        const read = await fetchFile(ref, {
          where,
          courseId: orig?.courseId ?? null,
          signal: abort.signal,
          link: () => previewLink(fileId),
        })
        set({ state: 'ready', uri: read.uri, fromDevice: false })
      } catch (error) {
        if (abort.signal.aborted) return
        const end = conversionEndOf(error)
        if (end) set({ state: 'ended', end })
        else if (copy) set({ state: 'ready', uri: copy.uri, fromDevice: true })
        else if (isUnreachable(error) || !onlineManager.isOnline()) set({ state: 'offline', retry })
        else set({ state: 'failed', retry })
      }
    })()
    return () => {
      abort.abort()
      if (scratch) dropScratch(ref.fileId)
    }
  }, [enabled, fileId, name, mimeType, size, modifiedAt, attempt, again])

  useWhenOnline(enabled && source.state === 'offline', again)

  return enabled ? source : { state: 'idle' }
}
