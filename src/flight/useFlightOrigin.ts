import { useNavigation } from 'expo-router'

/** The parts of a navigation object this needs (the native stack's event isn't in the generic type). */
interface Nav {
  getState(): { type?: string } | undefined
  getParent(): Nav | undefined
  addListener(
    type: 'transitionEnd',
    listener: (e: { data?: { closing?: boolean } }) => void,
  ): () => void
}

/**
 * For a view that opens a flight (pass the result as the origin's `whenBack`): subscribes to its
 * screen appearing again, which is the native stack's `transitionEnd` on the route that holds it
 * (in the nearest stack: a tab's screen listens on the tab navigator's route). A closing flight
 * waits for it before shrinking home, so the pushed screen is really gone from under it.
 */
export function useFlightOrigin(): (listener: () => void) => () => void {
  const navigation = useNavigation() as unknown as Nav
  return (listener) => {
    let nav: Nav | undefined = navigation
    while (nav && nav.getState()?.type !== 'stack') nav = nav.getParent()
    if (!nav) return () => {}
    return nav.addListener('transitionEnd', (e) => {
      if (!e.data?.closing) listener()
    })
  }
}
