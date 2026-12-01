/**
 * The extension fields some refusals carry in their problem body, read through the contract's
 * schemas (`/openapi/v1.json`), so a renamed field fails the typecheck. Still checked at runtime: a
 * body can be missing or another shape (a bare 401, a proxy's error).
 */
import { ApiError } from '@/api/http'
import type { components } from '@/api/schema'

type Schemas = components['schemas']

export type CodeField = Schemas['WrongCode']['field']

/** One wrong code of `/me/email/change/verify`: which field, and whether only new codes help. */
export type WrongCode = { field: CodeField; sendNew: boolean }

/** The error's body as the problem schema `T`, every field optional until checked. */
function body<T>(error: unknown): Partial<T> | null {
  if (!(error instanceof ApiError)) return null
  const value = error.body
  return typeof value === 'object' && value !== null ? (value as Partial<T>) : null
}

/**
 * `wrongCodes` (`WrongCodesProblem`): `[{ field, burned, expired }]`. `burned` (five wrong tries)
 * or `expired` (expired, used, never sent): only new codes help. Both false: it was mistyped.
 */
export function wrongCodes(error: unknown): WrongCode[] {
  const listed: unknown = body<Schemas['WrongCodesProblem']>(error)?.wrongCodes
  if (!Array.isArray(listed)) return []
  const out: WrongCode[] = []
  for (const entry of listed) {
    const item: Partial<Schemas['WrongCode']> =
      typeof entry === 'object' && entry !== null ? (entry as Partial<Schemas['WrongCode']>) : {}
    const field = item.field
    if (field !== 'code' && field !== 'currentCode') continue
    out.push({ field, sendNew: item.burned === true || item.expired === true })
  }
  return out
}

/**
 * `409 account-uses-another-email` (`AccountUsesAnotherEmailProblem`): the account's email, masked,
 * and whether UPT is linked to it.
 */
export function movedAccount(error: unknown): { emailHint: string; uptLinked: boolean } {
  const details = body<Schemas['AccountUsesAnotherEmailProblem']>(error)
  return {
    emailHint: typeof details?.emailHint === 'string' ? details.emailHint : '',
    uptLinked: details?.uptLinked === true,
  }
}

/**
 * `409 upt-previously-linked` (`EmailHintProblem`): the masked address of the account the UPT
 * account was unlinked from ("s***@gmail.com").
 */
export function previousAccountHint(error: unknown): string {
  const hint = body<Schemas['EmailHintProblem']>(error)?.emailHint
  return typeof hint === 'string' ? hint : ''
}
