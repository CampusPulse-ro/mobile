/**
 * What signing out would lose: work that is on this phone and not on Campus Virtual. An assignment
 * with files, handed-in files taken out or another text; answers that didn't arrive; messages that
 * didn't go yet; messages and posts that were started.
 */
import { allStages, stageKey, type Stage } from '@/activity/assign/staging'
import { queryClient } from '@/api/queryClient'
import {
  assignmentKey,
  assignmentsKey,
  type CvAssignment,
  type CvAssignmentDetail,
} from '@/campusVirtual/api'
import { keptNames } from '@/forms/kept'
import { waitingMessages } from '@/messages/outbox'

export interface Unsent {
  /** One per assignment: its name, or null when it isn't known here. */
  handIns: (string | null)[]
  /** Questionnaires and feedbacks whose answers were sent and didn't arrive: their names. */
  answers: string[]
  messages: number
  drafts: number
}

/** `<course>-<assignment>`; the others are messages and posts (`chat-…`, `post-…`, `forum-…`). */
const ASSIGNMENT = /^(\d+)-(\d+)$/

function assignmentOf(key: string, stage: Stage): { name: string | null } | null {
  const ids = ASSIGNMENT.exec(key)
  if (!ids) return null
  const [courseId, id] = [Number(ids[1]), Number(ids[2])]
  const detail = queryClient.getQueryData<CvAssignmentDetail>(assignmentKey(courseId, id))
  const same = stage.text === null || stage.text === detail?.submission.text
  // Their own text put aside for the one on Campus Virtual ("Put mine back"): only this phone has it.
  const aside = !!stage.textAside?.trim()
  if (stage.files.length === 0 && stage.removed.length === 0 && same && !aside) return null
  const listed = queryClient
    .getQueryData<CvAssignment[]>(assignmentsKey)
    ?.find((item) => stageKey(item.courseId, item.id) === key)
  return { name: detail?.assignment.name ?? listed?.name ?? null }
}

export function unsentWork(): Unsent {
  const handIns: Unsent['handIns'] = []
  let drafts = 0
  for (const [key, stage] of allStages()) {
    if (ASSIGNMENT.test(key)) {
      const assignment = assignmentOf(key, stage)
      if (assignment) handIns.push(assignment.name)
    } else if (stage.files.length > 0 || stage.text?.trim() || stage.subject.trim()) drafts++
  }
  return { handIns, answers: keptNames(), messages: waitingMessages(), drafts }
}

export const isAnything = ({ handIns, answers, messages, drafts }: Unsent) =>
  handIns.length + answers.length + messages + drafts > 0
