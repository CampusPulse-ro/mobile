import { useEffect, useState, type RefObject } from 'react'
import { Keyboard, Platform, type View } from 'react-native'

/**
 * How much of `view` the keyboard covers, on Android (0 on iOS, where a ScrollView's
 * `automaticallyAdjustKeyboardInsets` does it). The app draws edge to edge, so Android doesn't
 * shrink the screen for the keyboard: a form's buttons stayed under it, and a tap there landed on
 * the keyboard (#56, #57). Pad the ScrollView's content by it, with `view` the screen's frame
 * around the ScrollView. Measured rather than assumed, so a device that does resize the window for
 * the keyboard gets no extra space.
 */
export function useKeyboardOverlap(view: RefObject<View | null>): number {
  const [overlap, setOverlap] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'android') return
    // The measurement answers later: one that arrives after the keyboard closed (or opened again)
    // belongs to an old keyboard and is dropped.
    let shownAt = 0
    const shown = Keyboard.addListener('keyboardDidShow', (event) => {
      const at = ++shownAt
      // From the keyboard's top, not its reported height, which leaves out the navigation bar.
      const { screenY } = event.endCoordinates
      view.current?.measureInWindow((_x, y, _width, height) => {
        if (at === shownAt) setOverlap(Math.min(height, Math.max(0, y + height - screenY)))
      })
    })
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      shownAt++
      setOverlap(0)
    })
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [view])
  return overlap
}
