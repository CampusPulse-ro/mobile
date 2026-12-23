import { useLocalSearchParams } from 'expo-router'
import { useRef } from 'react'

import { campusVirtualUrl } from '@/config'
import { useConnected } from '@/courses/api'
import {
  answersOf,
  draftsOf,
  isAnswered,
  keep,
  readFeedback,
  readPage,
  savePage,
  submitFeedback,
  useFeedback,
  type Draft,
  type FeedbackPage,
} from '@/feedback/api'
import { FeedbackQuestion } from '@/feedback/Item'
import { AnsweringScreen } from '@/forms/AnsweringScreen'
import type { Answerable } from '@/forms/PagedAnswering'

/** Answering a feedback (`/feedback/<cmid>`), a page at a time. */
export default function FeedbackScreen() {
  const cmid = Number(useLocalSearchParams<{ cmid: string }>().cmid)
  const { connected } = useConnected()
  const feedback = useFeedback(cmid, { enabled: connected && cmid > 0 })
  const { data } = feedback
  /** When it was last submitted before this time ("" = never): a later one means it arrived. */
  const before = useRef<string | null>(null)

  const kind: Answerable<FeedbackPage, Draft> = {
    readable: false,
    questions: (page) => page.items.map((item) => item.id),
    drafts: (page) => draftsOf(page.items),
    missing: (page, drafts) =>
      page.items
        .filter((item) => item.required && !isAnswered(item, drafts[item.id]))
        .map((item) => item.id),
    save: (page, drafts, move) => savePage(cmid, page.page, answersOf(page.items, drafts), move),
    send: (page, drafts) => {
      if (data) before.current ??= data.submitted ? (data.submittedAt ?? 'before') : ''
      return submitFeedback(cmid, page.page, answersOf(page.items, drafts))
    },
    wasSent: async () => {
      const now = await readFeedback(cmid)
      if (before.current === null) throw new Error('nothing to compare with')
      const sent =
        now.submitted && (before.current === '' || (now.submittedAt ?? '') > before.current)
      if (sent) keep(now)
      return sent
    },
    render: (page, id, field) => (
      <FeedbackQuestion
        item={page.items.find((item) => item.id === id)!}
        courseId={data?.courseId ?? 0}
        {...field}
      />
    ),
  }
  return (
    <AnsweringScreen
      id={`feedback-${cmid}`}
      title={data?.name ?? ''}
      cvUrl={data?.cvUrl ?? `${campusVirtualUrl}/mod/feedback/view.php?id=${cmid}`}
      read={(signal) => readPage(cmid, 1, signal)}
      kind={kind}
      onLeft={() => void feedback.refetch()}
    />
  )
}
