/**
 * The extension fields some refusals carry in their problem body, read through the contract's
 * schemas (`/openapi/v1.json`), so a renamed field fails the typecheck.
 */
import { ApiError } from '@/api/http'
import type { components } from '@/api/schema'

type Schemas = components['schemas']

export type CodeField = Schemas['WrongCode']['field']

/** One wrong code of `/me/email/change/verify`: which field, and whether only new codes help. */
export type WrongCode = { field: CodeField; sendNew: boolean }

/**
 * A problem schema's fields with every value still `unknown`: a body can be missing or another
 * shape (a bare 401, a proxy's error), so each value is checked before use. The names are the
 * contract's.
 */
type Unchecked<T> = { [K in keyof T]?: unknown }

function body<T>(error: unknown): Unchecked<T> | null {
  if (!(error instanceof ApiError)) return null
  const value = error.body
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Unchecked<T>)
    : null
}

/** Every field a wrong code can name: a field the contract adds or renames fails the typecheck. */
const FIELDS: Record<CodeField, true> = { code: true, currentCode: true }

function isCodeField(value: unknown): value is CodeField {
  return typeof value === 'string' && FIELDS[value as CodeField] === true
}

/**
 * `wrongCodes` (`WrongCodesProblem`): `[{ field, burned, expired }]`. `burned` (five wrong tries)
 * or `expired` (expired, used, never sent): only new codes help. Both false: it was mistyped.
 */
export function wrongCodes(error: unknown): WrongCode[] {
  const listed = body<Schemas['WrongCodesProblem']>(error)?.wrongCodes
  if (!Array.isArray(listed)) return []
  const out: WrongCode[] = []
  for (const entry of listed as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue
    const item = entry as Unchecked<Schemas['WrongCode']>
    if (!isCodeField(item.field)) continue
    out.push({ field: item.field, sendNew: item.burned === true || item.expired === true })
  }
  return out
}

/**
 * `409 account-uses-another-email` (`AccountUsesAnotherEmailProblem`): the account's email, masked,
 * and whether UPT is linked to it.
 */
export function movedAccount(error: unknown): { emailHint: string; uptLinked: boolean } {
  const details = body<Schemas['AccountUsesAnotherEmailProblem']>(error)
  const hint = details?.emailHint
  return { emailHint: typeof hint === 'string' ? hint : '', uptLinked: details?.uptLinked === true }
}

/**
 * `409` of unlinking UPT (`UnlinkUptProblem`): the masked address its code goes to, or from when it
 * can be unlinked (ms).
 */
export function unlinkRefusal(error: unknown): { emailHint: string; availableAt: number | null } {
  const details = body<Schemas['UnlinkUptProblem']>(error)
  const { emailHint, availableAt } = details ?? {}
  const at = typeof availableAt === 'string' ? Date.parse(availableAt) : NaN
  return {
    emailHint: typeof emailHint === 'string' ? emailHint : '',
    availableAt: Number.isNaN(at) ? null : at,
  }
}

/** `409 link-code-required` of linking UPT (`LinkUptProblem`): the masked address its code goes to. */
export function linkCodeHint(error: unknown): string {
  const hint = body<Schemas['LinkUptProblem']>(error)?.emailHint
  return typeof hint === 'string' ? hint : ''
}

/**
 * `409 upt-previously-linked` (`EmailHintProblem`): the masked address of the account the UPT
 * account was unlinked from ("s***@gmail.com").
 */
export function previousAccountHint(error: unknown): string {
  const hint = body<Schemas['EmailHintProblem']>(error)?.emailHint
  return typeof hint === 'string' ? hint : ''
}
