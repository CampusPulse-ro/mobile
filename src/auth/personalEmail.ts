/**
 * Whether to offer a personal address for sign-in codes in the timetable setup (api #76): set when a
 * first "Continue with UPT" made the account with its UPT address (codes to UPT's Outlook land in
 * Junk), taken once by the setup. In memory only, and only for a few minutes: it belongs to that
 * sign-in, not to a later visit to the setup ("Pick my group again"). Signing out drops it.
 * Profile has "Change email" any time.
 */
const FOR_MS = 10 * 60_000

let offeredAt: number | null = null

export function offerPersonalEmail(on: boolean) {
  offeredAt = on ? Date.now() : null
}

/** True once, shortly after such a sign-in. */
export function takePersonalEmailOffer(): boolean {
  const fresh = offeredAt !== null && Date.now() - offeredAt < FOR_MS
  offeredAt = null
  return fresh
}
