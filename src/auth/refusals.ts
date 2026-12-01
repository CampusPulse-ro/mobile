/**
 * The details some refusals carry in their problem body (api PR #78). They are ProblemDetails
 * extensions, not in the OpenAPI document, so they're read here by hand, defensively: a body can be
 * missing or another shape (a bare 401, a proxy's error).
 */
import { ApiError } from '@/api/http'

export type CodeField = 'code' | 'currentCode'

/** One wrong code of `/me/email/change/verify`: which field, and whether only new codes help. */
export type WrongCode = { field: CodeField; sendNew: boolean }

function body(error: unknown): Record<string, unknown> | null {
  if (!(error instanceof ApiError)) return null
  const value = error.body
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

/**
 * `wrongCodes`: `[{ field, burned, expired }]`. `burned` (five wrong tries) or `expired` (expired,
 * used, never sent): only new codes help. Both false: it was mistyped.
 */
export function wrongCodes(error: unknown): WrongCode[] {
  const listed = body(error)?.wrongCodes
  if (!Array.isArray(listed)) return []
  const out: WrongCode[] = []
  for (const entry of listed) {
    const item =
      typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>) : {}
    const field = item.field
    if (field !== 'code' && field !== 'currentCode') continue
    out.push({ field, sendNew: item.burned === true || item.expired === true })
  }
  return out
}

/** `409 account-uses-another-email`: the account's email, masked, and whether UPT is linked to it. */
export function movedAccount(error: unknown): { emailHint: string; uptLinked: boolean } {
  const details = body(error)
  const hint = details?.emailHint
  return {
    emailHint: typeof hint === 'string' ? hint : '',
    uptLinked: details?.uptLinked === true,
  }
}
