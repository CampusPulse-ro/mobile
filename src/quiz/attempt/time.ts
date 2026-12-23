import { AppState } from 'react-native'

/**
 * Time that passes on this phone (ms). `Date.now()` jumps when the phone's clock is corrected;
 * `performance.now()` doesn't, but stands still while the phone sleeps: the app is closed or behind
 * another one then, so what it missed is added when it comes back.
 */
export const steady = () => performance.now() + slept
let slept = 0
/**
 * The time the app was in front (ms): behind another one its code stands still, and an answer that
 * came meanwhile seems to have taken as long as the student was away.
 */
export const awake = () => (left ? left.passed : performance.now()) - away
let away = 0
/**
 * How often time was added because the phone slept, by what its clock said. When someone corrected
 * that clock meanwhile, the time added is wrong.
 */
export const guesses = () => guessed
let guessed = 0
let left: { wall: number; passed: number } | null = null
AppState.addEventListener('change', (state) => {
  if (state !== 'active') left ??= { wall: Date.now(), passed: performance.now() }
  else if (left) {
    const missed = Math.max(0, Date.now() - left.wall - (performance.now() - left.passed))
    slept += missed
    if (missed > 1000) guessed++
    away += performance.now() - left.passed
    left = null
  }
})

/**
 * The server's clock, by which an attempt is timed. Each answer says the server's time at some
 * moment between asking and hearing it, so its clock is at least that far, and at most as far as if
 * it had answered at once. The earliest that all of them allow counts: a slow answer changes nothing.
 */
export class ServerClock {
  /** The server's time minus `steady()`. */
  private from: number
  private to = Infinity

  constructor(serverTime: string, askedAt: number) {
    this.from = -Infinity
    this.heard(serverTime, askedAt)
  }
  now = () => steady() + this.from

  /** An answer to what was asked at `askedAt` (`steady`). */
  heard(serverTime: string, askedAt: number) {
    const at = Date.parse(serverTime)
    this.within(at - steady(), at - askedAt)
  }
  /** It is known to be this late there. */
  atLeast = (time: number) => this.within(time - steady(), Infinity)
  /** It is known not to be later there. */
  atMost = (time: number) => this.within(-Infinity, time - steady())

  private within(from: number, to: number) {
    if (from > this.to || to < this.from) {
      // Not possible with what was heard before: time jumped here, so only the latest counts.
      this.from = Number.isFinite(from) ? from : to
      this.to = to
    } else {
      this.from = Math.max(this.from, from)
      this.to = Math.min(this.to, to)
    }
  }
}
