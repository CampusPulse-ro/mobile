/**
 * The checks a save must pass before anything is sent (the web's `assign/checks.ts`): Moodle's web
 * service checks none of types, count or size, so CampusPulse does, and the API checks again.
 */
import type { CvAssignment, CvSubmission } from '@/campusVirtual/api'

export type FileProblem =
  | { kind: 'wrongType'; types: string[] }
  | { kind: 'tooBig'; max: number }
  | { kind: 'emptyFile' }
  /** The picker didn't say how big it is, so it can't be checked (or declared to the API). */
  | { kind: 'unknownSize' }
  | { kind: 'duplicate' }

export type SetProblem =
  | { kind: 'typesUnknown' }
  | { kind: 'tooMany'; count: number; max: number }
  | { kind: 'nothing' }
  /** Every file taken out and no text: Campus Virtual can't keep an empty submission. */
  | { kind: 'empty' }
  | { kind: 'tooManyWords'; words: number; limit: number }
  | { kind: 'embedded' }
  | { kind: 'statement' }

/** Words as Moodle counts them (`count_words`): apostrophes and dashes join, `_` splits, 1.5 is one. */
export function countWords(text: string): number {
  const plain = text
    .replace(/_/g, ' ')
    .replace(/['"’-]/g, '')
    .replace(/([0-9])[.,]([0-9])/g, '$1$2')
  return plain.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
}

/** `.pdf` from `Report.PDF`; '' without one. */
export function extensionOf(name: string): string {
  const at = name.lastIndexOf('.')
  return at > 0 ? name.slice(at).toLowerCase() : ''
}

/** One new file's problems against the assignment's limits (`all`: every file the save would leave). */
export function fileProblems(
  file: { name: string; size: number | null },
  all: { name: string }[],
  rules: CvAssignment,
): FileProblem[] {
  const limits = rules.files
  if (!limits) return []
  const problems: FileProblem[] = []
  if (limits.types.length > 0 && !limits.types.includes(extensionOf(file.name)))
    problems.push({ kind: 'wrongType', types: limits.types })
  if (file.size === null) problems.push({ kind: 'unknownSize' })
  else if (file.size === 0) problems.push({ kind: 'emptyFile' })
  else if (limits.maxBytes > 0 && file.size > limits.maxBytes)
    problems.push({ kind: 'tooBig', max: limits.maxBytes })
  const lower = file.name.toLowerCase()
  if (all.filter((other) => other.name.toLowerCase() === lower).length > 1)
    problems.push({ kind: 'duplicate' })
  return problems
}

/**
 * What stops the whole save, beyond the files' own problems: unknown types (nothing is uploaded),
 * too many files (the kept ones count), nothing to send, nothing left, the word limit, text with
 * images added on Campus Virtual, the statement not accepted.
 */
export function setProblems({
  rules,
  submission,
  added,
  files,
  filesChanged,
  text,
  statementAccepted,
  needsStatement,
}: {
  rules: CvAssignment
  submission: CvSubmission
  /** The new files. */
  added: { name: string }[]
  /** Every file Campus Virtual would have after the save: the kept ones, then the new ones. */
  files: { name: string }[]
  /** Files were added or taken out (the save sends the file set). */
  filesChanged: boolean
  /** The edited online text, or null when it isn't being changed. */
  text: string | null
  statementAccepted: boolean
  needsStatement: boolean
}): SetProblem[] {
  const problems: SetProblem[] = []
  if (rules.files && added.length > 0 && rules.files.unknownTypes)
    problems.push({ kind: 'typesUnknown' })
  if (rules.files && filesChanged && files.length > rules.files.maxFiles)
    problems.push({ kind: 'tooMany', count: files.length, max: rules.files.maxFiles })
  if (!filesChanged && (text === null || text === submission.text))
    problems.push({ kind: 'nothing' })
  else if (filesChanged && files.length === 0 && !(text ?? submission.text).trim())
    problems.push({ kind: 'empty' })
  if (text !== null && rules.onlineText) {
    const words = countWords(text)
    const limit = rules.onlineText.wordLimit
    if (limit !== null && words > limit) problems.push({ kind: 'tooManyWords', words, limit })
    if (submission.textHasEmbeddedFiles && text !== submission.text)
      problems.push({ kind: 'embedded' })
  }
  if (needsStatement && !statementAccepted) problems.push({ kind: 'statement' })
  return problems
}
