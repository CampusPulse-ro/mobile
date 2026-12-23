/** A recording as it plays through links that work for ten minutes each. */
export interface Stream {
  /** The second it is at, and whether it plays: how it goes on after a new link. */
  time: number
  playing: boolean
  /** New links since it last played for a while, and how long it has played since the last one. */
  renewals: number
  played: number
  /** A new link is on its way: what the player says meanwhile isn't where it was. */
  renewing: boolean
}

/** New links in a row that didn't get it playing: then it isn't the link. */
const IN_A_ROW = 3
/** Played this long, the last link worked; the next one only expired. */
const PLAYS_ON = 10

export const newStream = (): Stream => ({
  time: 0,
  playing: false,
  renewals: 0,
  played: 0,
  renewing: false,
})

/** Where it is now. Only what really plays counts as playing on: a jump doesn't. */
export function movedTo(stream: Stream, time: number) {
  if (stream.renewing) return
  const step = time - stream.time
  if (step > 0 && step < 5) stream.played += step
  if (stream.played >= PLAYS_ON) stream.renewals = 0
  stream.time = time
}

/**
 * The player stopped with an error: a new link (`load` it), then on from the same second, playing
 * if it was. False when there was no point, or it didn't work: the stream can't be played.
 */
export async function goOn(
  stream: Stream,
  renew: (() => Promise<string>) | null,
  load: (uri: string, from: number, play: boolean) => Promise<void>,
): Promise<boolean> {
  // The same error again, while its new link is on its way.
  if (stream.renewing) return true
  if (!renew || stream.renewals >= IN_A_ROW) return false
  stream.renewals += 1
  stream.played = 0
  stream.renewing = true
  try {
    await load(await renew(), stream.time, stream.playing)
    return true
  } catch {
    return false
  } finally {
    stream.renewing = false
  }
}
