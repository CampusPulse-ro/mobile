/** Virtual time: a minute of an attempt in a millisecond. Installed for every test (`setup.ts`). */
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
  Date.now = () => now
}

export function resetTime() {
  now = START
  timers = []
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
