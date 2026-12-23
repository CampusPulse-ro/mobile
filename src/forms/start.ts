import { ApiError } from '@/api/client'
import { recallSend } from '@/api/once'

import { dropAnswers, keptAnswers } from './kept'
import type { Answerable, AnswerPage } from './PagedAnswering'

/**
 * The page to start from: the first one, or the one that was being sent when no answer came. That
 * one is looked for first: it may have arrived since.
 */
export async function openAnswers<P extends AnswerPage, D>(
  kind: Pick<Answerable<P, D>, 'key' | 'read' | 'look'>,
  signal?: AbortSignal,
): Promise<P | 'arrived'> {
  const kept = keptAnswers<P, D>(kind.key)
  if (!kept) return kind.read(1, signal)
  const there = kind.look.arrived(kept.before, await kind.look.read())
  if (there) {
    dropAnswers(kind.key)
    return 'arrived' as const
  }
  recallSend(kind.key, { before: kept.before, what: kept.what, untold: there === null })
  try {
    return await kind.read(kept.page.page, signal)
  } catch (error) {
    // Nothing is begun any more: they are filled in when the student gets to that page.
    if (kept.page.page > 1 && error instanceof ApiError && error.status === 404)
      return kind.read(1, signal)
    throw error
  }
}
