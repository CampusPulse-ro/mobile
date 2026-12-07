import { useNavigation, useRouter } from 'expo-router'
import { useEffect } from 'react'
import { BackHandler } from 'react-native'

import { flights, measure } from './store'

interface TransitionEvents {
  addListener(
    type: 'transitionEnd',
    listener: (e: { data?: { closing?: boolean } }) => void,
  ): () => void
}

/**
 * For a screen that a flight may have opened. It tells the flight when it is really on screen: the
 * native stack's `transitionEnd` (its appearance has been drawn; a layout alone is too early, and the
 * screen beneath showed through on a slow phone), then one more frame; a fallback after 800 ms. Its
 * `close` (the back arrow, and system Back) runs the flight home into the row it came from,
 * re-measured, or just goes back when it came without one; the flight starts home once this screen
 * has unmounted.
 */
export function useFlightScreen(originKey: string, originFill: string) {
  const router = useRouter()
  // The native stack's own event, which the generic navigation type doesn't list.
  const navigation = useNavigation() as unknown as TransitionEvents
  useEffect(() => {
    const land = () => requestAnimationFrame(() => flights.land())
    const fallback = setTimeout(land, 800)
    const unsubscribe = navigation.addListener('transitionEnd', (e) => {
      if (!e.data?.closing) {
        clearTimeout(fallback)
        land()
      }
    })
    return () => {
      clearTimeout(fallback)
      unsubscribe()
    }
  }, [navigation])
  const close = async () => {
    const flight = flights.get()
    if (!flight || flight.origin.key !== originKey) {
      if (router.canGoBack()) router.back()
      else router.replace('/')
      return
    }
    const rect = await measure(flights.view(originKey))
    flights.close({ pop: () => router.back(), rect, fill: originFill })
  }
  // Gone: a closing flight may now shrink home without this screen showing around it.
  useEffect(() => () => flights.away(), [])
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const flight = flights.get()
      if (!flight || flight.origin.key !== originKey) return false
      void close()
      return true
    })
    return () => sub.remove()
  })
  return { close }
}
