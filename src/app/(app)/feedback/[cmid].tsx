import { useLocalSearchParams } from 'expo-router'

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
    key: `feedback-${cmid}`,
    // Campus Virtual says only when it was last submitted: a later time is one more. For anonymous
    // answers it says no time, so a second one doesn't show.
    count: async () => {
      const now = await readFeedback(cmid)
      keep(now)
      const at = now.submittedAt === null ? null : Date.parse(now.submittedAt)
      return {
        count: now.submitted ? (at ?? 1) : 0,
        blind: now.submitted && at === null,
        open: now.inProgress,
      }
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
