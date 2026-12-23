/** A recording as it plays through links that work for ten minutes each. */
export interface Stream {
  /** The second it is at, and whether it plays: how it goes on after a new link. */
  time: number
  playing: boolean
  /** New links since it last played for a while, and how long it has played since the last one. */
  renewals: number
  played: number
}

/** New links in a row that didn't get it playing: then it isn't the link. */
const IN_A_ROW = 3
/** Played this long, the last link worked; the next one only expired. */
const PLAYS_ON = 10

export const newStream = (): Stream => ({ time: 0, playing: false, renewals: 0, played: 0 })

/** Where it is now. Only what really plays counts: a jump, or 0 while a new link loads, doesn't. */
export function movedTo(stream: Stream, time: number) {
  const step = time - stream.time
  if (step > 0 && step < 5) stream.played += step
  if (stream.played >= PLAYS_ON) stream.renewals = 0
  stream.time = time
}

/** Whether to try with another link (counted here). */
export function mayRenew(stream: Stream): boolean {
  if (stream.renewals >= IN_A_ROW) return false
  stream.renewals += 1
  stream.played = 0
  return true
}
