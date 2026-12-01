/**
 * Whether to offer a personal address for sign-in codes in the timetable setup (api #76): set when a
 * first "Continue with UPT" made the account with its UPT address (codes to UPT's Outlook land in
 * Junk), taken once by the setup. In memory only: it's an optional step, and Profile has "Change
 * email" any time.
 */
let offer = false

export function offerPersonalEmail(on: boolean) {
  offer = on
}

/** True once, right after such a sign-in. */
export function takePersonalEmailOffer(): boolean {
  const was = offer
  offer = false
  return was
}
