/**
 * Virtual time: a minute of an attempt in a millisecond. Installed for every test (`setup.ts`).
 * `Date.now` and `performance.now` pass together until a test corrects the phone's clock.
 */
interface Timer {
  id: number
  at: number
  every: number | null
  run: () => void
}

const START = Date.parse('2026-12-23T10:00:00Z')
const real = { setTimeout, setImmediate, now: Date.now }
let now = START
let timers: Timer[] = []
let nextId = 1
let corrected = 0
/** How long the phone has slept: its steady clock stands still then. */
let asleep = 0

function add(run: () => void, ms: number | undefined, every: boolean) {
  const wait = Math.max(0, ms ?? 0)
  const id = nextId++
  timers.push({ id, at: now + wait, every: every ? Math.max(1, wait) : null, run })
  return id
}
const drop = (id: unknown) => {
  timers = timers.filter((timer) => timer.id !== id)
}

export function installClock() {
  Object.assign(globalThis, {
    setTimeout: (run: () => void, ms?: number) => add(run, ms, false),
    setInterval: (run: () => void, ms?: number) => add(run, ms, true),
    clearTimeout: drop,
    clearInterval: drop,
  })
  Date.now = () => now + corrected
  performance.now = () => now - START - asleep
}

/** Someone, or the network, corrects the phone's clock by this much. */
export const correctClock = (ms: number) => {
  corrected += ms
}
/** The time it is on the server, whatever this phone thinks. */
export const realNow = () => now

export function resetTime() {
  now = START
  corrected = 0
  asleep = 0
  timers = []
}

/**
 * The app is behind another one, or the phone sleeps: no timer runs for `ms`. What is due runs at the
 * next `pass`.
 */
export async function frozen(ms: number, { sleeping = false } = {}) {
  await settle()
  now += ms
  if (sleeping) asleep += ms
}

/** Lets everything that is ready run. */
export const settle = async () => {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => real.setImmediate(() => resolve(0)))
}

/** Lets `ms` pass, timer by timer. */
export async function pass(ms: number) {
  const until = now + ms
  await settle()
  for (;;) {
    const next = timers.filter((timer) => timer.at <= until).sort((a, b) => a.at - b.at)[0]
    if (!next) break
    now = Math.max(now, next.at)
    if (next.every === null) drop(next.id)
    else next.at = now + next.every
    next.run()
    await settle()
  }
  now = until
  await settle()
}
