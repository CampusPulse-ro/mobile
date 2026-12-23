/**
 * The student's CampusPulse account (`GET /me`): its verified email, and whether UPT is linked.
 * Linking runs UPT's Microsoft sign-in and hands its access token to the API once; Microsoft's
 * tokens aren't kept.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import type { components } from '@/api/schema'
import { connectAfterUpt } from '@/campusVirtual/afterUpt'
import { currentLanguage } from '@/i18n'

import { microsoftAccessToken } from './microsoft'

export type Me = components['schemas']['MeResponse']

/**
 * Not `['me', 'account']`, the key app 0.1.3 stored `GET /me` under before it had `identities` and
 * `uptLinked`: a new key never reads that old offline copy, and the rest of the cache is kept.
 */
export const meKey = ['me', 'profile'] as const

export function useMe({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: meKey,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me', { signal })),
    enabled,
  })
}

/** The linked UPT account, if any. */
export function uptIdentity(me: Me | undefined) {
  return me?.identities.find((identity) => identity.provider === 'upt-microsoft') ?? null
}

/** What the student knows the account by: one made with UPT alone has no email of its own. */
export const accountName = (me: Me) => me.email ?? uptIdentity(me)?.email ?? me.displayName

/**
 * Links a UPT account: Microsoft's page, then `POST /me/identities/upt-microsoft`. Resolves the
 * updated account, or null when the student closed the page. API errors (`identity-in-use`,
 * `already-linked`, `microsoft-token-invalid`) come back as `ApiError`s.
 */
export function useLinkUpt() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (): Promise<Me | null> => {
      const accessToken = await microsoftAccessToken()
      if (!accessToken) return null
      return unwrap(await api.POST('/me/identities/upt-microsoft', { body: { accessToken } }))
    },
    onSuccess: (me) => {
      if (!me) return
      queryClient.setQueryData(meKey, me)
      // Linked: Campus Virtual connects in the same go when it isn't already.
      void connectAfterUpt()
    },
  })
}

/** Unlinks UPT; the API refuses (`last-sign-in-method`) when the account has no email. */
export function useUnlinkUpt() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      unwrap(await api.DELETE('/me/identities/upt-microsoft'))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: meKey }),
  })
}

/**
 * Unlinking when the account's email changed a short while ago (`unlink-code-required`): a code to
 * the address it had before, then the unlinking.
 */
export async function startUnlinkUpt() {
  return unwrap(
    await api.POST('/me/identities/upt-microsoft/unlink/start', {
      body: { language: currentLanguage() },
    }),
  )
}

export async function verifyUnlinkUpt(code: string): Promise<void> {
  unwrap(await api.POST('/me/identities/upt-microsoft/unlink/verify', { body: { code } }))
}

/**
 * Adding an email to an account that has none (one made with UPT whose address another account
 * has): a code to the address, then `verifyAddedEmail`. Until then UPT can't be unlinked
 * (`last-sign-in-method`): it's the only way in. `email-in-use`: another account has the address.
 */
export async function sendAddEmailCode(email: string) {
  return unwrap(await api.POST('/me/email/start', { body: { email, language: currentLanguage() } }))
}

export async function verifyAddedEmail(email: string, code: string): Promise<Me> {
  return unwrap(await api.POST('/me/email/verify', { body: { email, code } }))
}

/**
 * Replacing the account's email with another (api #76; a personal one, since codes to UPT's
 * Outlook land in Junk). A code goes to the new address and, when `currentCodeRequired` (no UPT
 * linked), one to the current address too; `verifyEmailChange` takes both.
 */
export async function startEmailChange(email: string) {
  return unwrap(
    await api.POST('/me/email/change/start', { body: { email, language: currentLanguage() } }),
  )
}

export async function verifyEmailChange(input: {
  email: string
  code: string
  currentCode?: string
}): Promise<Me> {
  return unwrap(
    await api.POST('/me/email/change/verify', {
      body: { ...input, language: currentLanguage() },
    }),
  )
}
