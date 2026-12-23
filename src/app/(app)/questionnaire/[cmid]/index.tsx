import { useLocalSearchParams } from 'expo-router'

import { campusVirtualUrl } from '@/config'
import { useConnected } from '@/courses/api'
import { AnsweringScreen } from '@/forms/AnsweringScreen'
import type { Answerable } from '@/forms/PagedAnswering'
import { answersOf, draftsOf, isAnswered, type Draft } from '@/questionnaire/answers'
import {
  keep,
  readPage,
  readQuestionnaire,
  savePage,
  submitQuestionnaire,
  useQuestionnaire,
  type QuestionnairePage,
} from '@/questionnaire/api'
import { QuestionnaireQuestion } from '@/questionnaire/Question'

/** The questions by where they are on the page: a label has no id of its own. */
const keyOf = (question: QuestionnairePage['questions'][number], index: number) =>
  question.id ?? -1 - index
const at = (page: QuestionnairePage, key: number) =>
  page.questions.find((question, index) => keyOf(question, index) === key)!

/** Answering a questionnaire (`/questionnaire/<cmid>`), a page at a time. */
export default function QuestionnaireScreen() {
  const cmid = Number(useLocalSearchParams<{ cmid: string }>().cmid)
  const { connected } = useConnected()
  const questionnaire = useQuestionnaire(cmid, { enabled: connected && cmid > 0 })
  const { data } = questionnaire

  const kind: Answerable<QuestionnairePage, Draft> = {
    readable: true,
    questions: (page) => page.questions.map(keyOf),
    drafts: (page) => draftsOf(page.questions),
    missing: (page, drafts) =>
      page.questions.flatMap((q) =>
        q.id !== null && q.required && !isAnswered(q, drafts[q.id]) ? [q.id] : [],
      ),
    save: (page, drafts, move) =>
      savePage(cmid, page.page, answersOf(page.questions, drafts), move),
    send: (page, drafts) => submitQuestionnaire(cmid, page.page, answersOf(page.questions, drafts)),
    key: `questionnaire-${cmid}`,
    count: async () => {
      const now = await readQuestionnaire(cmid)
      keep(now)
      const { length } = now.submissions
      // One that lists none of the student's own may just not show them. That it can't be answered
      // any more says nothing: it may have closed.
      return { count: length, blind: length === 0, open: now.inProgress }
    },
    notice: (page) => page.notice,
    numbered: (page, number) =>
      page.questions.find((q) => q.number?.replace(/\D+$/, '') === number)?.id ?? null,
    render: (page, key, field) => (
      <QuestionnaireQuestion question={at(page, key)} courseId={data?.courseId ?? 0} {...field} />
    ),
  }
  return (
    <AnsweringScreen
      id={`questionnaire-${cmid}`}
      title={data?.name ?? ''}
      cvUrl={data?.cvUrl ?? `${campusVirtualUrl}/mod/questionnaire/view.php?id=${cmid}`}
      read={(signal) => readPage(cmid, 1, signal)}
      kind={kind}
      onLeft={() => void questionnaire.refetch()}
    />
  )
}
