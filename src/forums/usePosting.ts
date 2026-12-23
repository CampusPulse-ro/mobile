import { onlineManager } from '@tanstack/react-query'
import { useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

import {
  addFiles,
  clearStage,
  removeFile,
  setSubject,
  setText,
  useStage,
} from '@/activity/assign/staging'
import { pickFrom, type Source } from '@/activity/assign/sources'
import { useAssignmentText } from '@/activity/text'
import { ApiError, campusVirtualRefused, mayHaveHappened } from '@/api/client'
import { haptic } from '@/design/haptics'

import type { Draft } from './api'

/** What Campus Virtual, or the API's own checks, said when a post didn't go. */
function refusalOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null
  const body = (error.body ?? {}) as {
    detail?: string
    reasons?: string[]
    inputProblems?: { kind: string; name?: string }[]
  }
  if (body.reasons?.length) return body.reasons.join(' ')
  if (body.inputProblems?.length) return body.inputProblems.map((p) => p.name ?? p.kind).join(', ')
  return body.detail ?? null
}

/** When to look for a post that had no answer (ms, each after the look before it). */
const LOOK_AFTER = [1500, 4000, 8000]
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Posts sent without an answer and not found yet, by what they answer; outlives the screen. */
const unanswered = new Map<string, { draft: Draft; look: () => Promise<unknown> }>()

const sameDraft = (a: Draft, b: Draft) =>
  a.message === b.message &&
  a.subject === b.subject &&
  a.files.map((f) => f.id).join() === b.files.map((f) => f.id).join()

/** Sign-out: nothing of this student's is looked for any more. */
export const forgetPosting = () => unanswered.clear()

/** Whether the phone is online, as it changes. */
const useOnline = () =>
  useSyncExternalStore(
    (changed) => onlineManager.subscribe(changed),
    () => onlineManager.isOnline(),
  )

/**
 * A forum post being written (`mobile-d/05` §5.2): its text and attachments, kept on the phone by
 * what they answer (`key`) until they are posted, so nothing is lost by leaving, a failure or a
 * restart; what still stops it; and sending it.
 */
export function usePosting(
  key: string,
  rules: { canAttach: boolean; maxAttachments: number; maxBytes: number | null },
  { subject: needsSubject = false }: { subject?: boolean } = {},
) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const online = useOnline()
  const stage = useStage(key)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const message = stage.text ?? ''
  const tooBig = rules.maxBytes
    ? stage.files.find((f) => (f.size ?? 0) > (rules.maxBytes ?? 0))
    : undefined

  /** Why it can't be posted yet; null when it can. Only `written` once something is written. */
  const problem = !message.trim()
    ? t('forum.writeFirst')
    : needsSubject && !stage.subject.trim()
      ? t('forum.subjectFirst')
      : stage.files.length > rules.maxAttachments
        ? t('forum.tooManyFiles', { max: rules.maxAttachments })
        : tooBig
          ? t('forum.fileTooBig', { name: tooBig.name, max: text.size(rules.maxBytes ?? 0) })
          : !online
            ? t('forum.needsConnection')
            : null

  /**
   * Sends it; what Campus Virtual then has, or null when it didn't go (the text stays). `landed`
   * looks for it there after a request that may have worked anyway (`mayHaveHappened`), and again
   * before it is sent once more: a post must never be there twice.
   */
  const send = async <T>(
    post: (draft: Draft) => Promise<T>,
    { groupId = null, landed }: { groupId?: number | null; landed?: () => Promise<T | null> } = {},
  ): Promise<T | null> => {
    const draft: Draft = {
      subject: needsSubject ? stage.subject.trim() : undefined,
      message: message.trim(),
      groupId,
      files: stage.files,
    }
    const done = (result: T) => {
      unanswered.delete(key)
      clearStage(key)
      haptic('success')
      return result
    }
    const fail = (words: string) => {
      setFailure(words)
      haptic('reject')
      return null
    }
    setFailure(null)
    if (!onlineManager.isOnline()) return fail(t('forum.needsConnection'))
    setSending(true)
    try {
      const before = unanswered.get(key)
      if (before) {
        // The last try had no answer, and may have arrived after the last look.
        let late: T | null
        try {
          late = (await before.look()) as T | null
        } catch {
          return fail(t('forum.notKnown'))
        }
        unanswered.delete(key)
        if (late !== null) {
          if (sameDraft(before.draft, draft)) return done(late)
          return fail(t('forum.landedBefore'))
        }
      }
      return done(await post(draft))
    } catch (error) {
      const said = refusalOf(error)
      if (landed && mayHaveHappened(error)) {
        unanswered.set(key, { draft, look: landed })
        // Campus Virtual's own error is an answer; else what is still on its way gets some time.
        for (const pause of campusVirtualRefused(error) ? [0] : LOOK_AFTER) {
          await wait(pause)
          try {
            const found = await landed()
            if (found !== null) return done(found)
          } catch {
            return fail(t('forum.notKnown'))
          }
        }
      }
      return fail(
        said && (!mayHaveHappened(error) || campusVirtualRefused(error))
          ? t('forum.refused', { message: said })
          : t('forum.failed'),
      )
    } finally {
      setSending(false)
    }
  }

  const attach = async (source: Source) => {
    const result = await pickFrom(
      source,
      { scan: t('assign.source.scanName'), photo: t('assign.source.photoName') },
      key,
    )
    if (result.kind === 'picked') addFiles(key, result.files)
    else if (result.kind !== 'cancelled')
      setFailure(t(result.kind === 'denied' ? 'assign.source.cameraDenied' : 'forum.attachFailed'))
  }

  return {
    message,
    subject: stage.subject,
    files: stage.files,
    empty: !message.trim() && stage.files.length === 0 && !stage.subject.trim(),
    problem,
    sending,
    failure,
    setMessage: (value: string) => setText(key, value === '' ? null : value),
    setSubject: (value: string) => setSubject(key, value),
    setFailure,
    attach,
    remove: (id: string) => removeFile(key, id),
    send,
  }
}
