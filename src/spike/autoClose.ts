/** S1's auto run: the open detail screen registers how to close itself, so the list can drive it. */
let closer: (() => void) | null = null
export const autoClose = {
  set(fn: (() => void) | null) {
    closer = fn
  },
  run() {
    closer?.()
  },
}
