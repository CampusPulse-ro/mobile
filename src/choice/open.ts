import type { components } from '@/api/schema'

export type Signup = components['schemas']['CampusVirtualSignup']

/** Where a sign-up stands now: the list can be a while old, its times decide (the web's). */
export function stateOf(signup: Signup, now: number): Signup['state'] {
  if (signup.state === 'closed') return 'closed'
  if (signup.opensAt && Date.parse(signup.opensAt) > now) return 'notOpen'
  if (signup.closesAt && Date.parse(signup.closesAt) <= now) return 'closed'
  return 'open'
}

/** A course's open sign-ups without an answer from the student, the soonest to close first. */
export function openFor(signups: Signup[], courseId: number, now: number): Signup[] {
  const closes = ({ closesAt }: Signup) => (closesAt ? Date.parse(closesAt) : Infinity)
  return signups
    .filter((s) => s.courseId === courseId && s.chosen.length === 0 && stateOf(s, now) === 'open')
    .sort((a, b) => closes(a) - closes(b))
}
