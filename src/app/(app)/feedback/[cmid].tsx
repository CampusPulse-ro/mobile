import { useLocalSearchParams } from 'expo-router'

import { queryClient } from '@/api/queryClient'
import { campusVirtualUrl } from '@/config'
import { useConnected } from '@/courses/api'
import {
  answersKey,
  answersOf,
  draftsOf,
  feedbackKey,
  isAnswered,
  keep,
  readFeedback,
  readPage,
  savePage,
  submitFeedback,
  useFeedback,
  type Draft,
  type Feedback,
  type FeedbackPage,
} from '@/feedback/api'
import { FeedbackQuestion } from '@/feedback/Item'
import { AnsweringScreen } from '@/forms/AnsweringScreen'
import { feedbackArrived, type Submitted } from '@/forms/arrived'
import type { Answerable } from '@/forms/PagedAnswering'

/** Answering a feedback (`/feedback/<cmid>`), a page at a time. */
export default function FeedbackScreen() {
  const cmid = Number(useLocalSearchParams<{ cmid: string }>().cmid)
  const { connected } = useConnected()
  const feedback = useFeedback(cmid, { enabled: connected && cmid > 0 })
  const { data } = feedback

  const kind: Answerable<FeedbackPage, Draft> = {
    readable: false,
    questions: (page) => page.items.map((item) => item.id),
    drafts: (page) => draftsOf(page.items),
    missing: (page, drafts) =>
      page.items
        .filter((item) => item.required && !isAnswered(item, drafts[item.id]))
        .map((item) => item.id),
    save: (page, drafts, move) => savePage(cmid, page.page, answersOf(page.items, drafts), move),
    send: (page, drafts) => submitFeedback(cmid, page.page, answersOf(page.items, drafts)),
    key: answersKey(cmid),
    read: (page, signal) => readPage(cmid, page, signal),
    look: {
      read: async (): Promise<Submitted> => {
        const now = await readFeedback(cmid)
        keep(now)
        return { submitted: now.submitted, submittedAt: now.submittedAt }
      },
      arrived: feedbackArrived,
    },
    closed: () => queryClient.getQueryData<Feedback>(feedbackKey(cmid))?.canAnswer === false,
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
      title={data?.name ?? ''}
      cvUrl={data?.cvUrl ?? `${campusVirtualUrl}/mod/feedback/view.php?id=${cmid}`}
      kind={kind}
      onLeft={() => void feedback.refetch()}
    />
  )
}
