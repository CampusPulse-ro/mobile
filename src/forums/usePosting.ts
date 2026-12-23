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
import { ApiError } from '@/api/client'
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
   * Sends it; true once Campus Virtual has it. The text stays when it didn't go. `landed` looks
   * after a request without an answer (a dropped connection, a timeout): the API finishes a post
   * that reached it, so sending again without looking could post it twice.
   */
  const send = async (
    post: (draft: Draft) => Promise<unknown>,
    { groupId = null, landed }: { groupId?: number | null; landed?: () => Promise<boolean> } = {},
  ) => {
    const done = () => {
      clearStage(key)
      haptic('success')
      return true
    }
    setFailure(null)
    if (!onlineManager.isOnline()) {
      setFailure(t('forum.needsConnection'))
      return false
    }
    setSending(true)
    try {
      await post({
        subject: needsSubject ? stage.subject.trim() : undefined,
        message: message.trim(),
        groupId,
        files: stage.files,
      })
      return done()
    } catch (error) {
      let known = true
      if (landed && !(error instanceof ApiError)) {
        try {
          if (await landed()) return done()
        } catch {
          known = false
        }
      }
      const said = refusalOf(error)
      setFailure(
        said ? t('forum.refused', { message: said }) : t(known ? 'forum.failed' : 'forum.notKnown'),
      )
      haptic('reject')
      return false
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
