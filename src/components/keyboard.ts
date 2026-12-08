import { useEffect, useRef, useState, type RefObject } from 'react'
import { Keyboard, Platform, type ScrollView, type TextInput, type View } from 'react-native'

import { space } from '@/design/legacy'

type Shown = { top: number }

/**
 * How much of `view` the keyboard covers, on Android (0 on iOS, where a ScrollView's
 * `automaticallyAdjustKeyboardInsets` does it). The app draws edge to edge, so Android doesn't
 * shrink the screen for the keyboard: a form's buttons stayed under it, and a tap there landed on
 * the keyboard (#56, #57). Pad the ScrollView's content by `overlap`, with `view` the screen's frame
 * around the ScrollView, and give that frame `onLayout`.
 *
 * Measured, not assumed, from the keyboard's top (its reported height leaves out the navigation
 * bar): a device that resizes the window for the keyboard gets no extra space. Measured again when
 * the frame's layout changes while the keyboard is up (a resize that lands late, a rotation), and a
 * measurement that answers after the keyboard closed or opened again is dropped.
 */
export function useKeyboardOverlap(view: RefObject<View | null>): {
  overlap: number
  onLayout: () => void
} {
  const [overlap, setOverlap] = useState(0)
  const shown = useRef<Shown | null>(null)
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const didShow = Keyboard.addListener('keyboardDidShow', (event) => {
      shown.current = { top: event.endCoordinates.screenY }
      measure(view, shown, setOverlap)
    })
    const didHide = Keyboard.addListener('keyboardDidHide', () => {
      shown.current = null
      setOverlap(0)
    })
    return () => {
      didShow.remove()
      didHide.remove()
    }
  }, [view])
  return { overlap, onLayout: () => measure(view, shown, setOverlap) }
}

function measure(
  view: RefObject<View | null>,
  shown: RefObject<Shown | null>,
  setOverlap: (overlap: number) => void,
) {
  const keyboard = shown.current
  if (!keyboard) return
  view.current?.measureInWindow((_x, y, _width, height) => {
    if (shown.current === keyboard) {
      setOverlap(Math.min(height, Math.max(0, y + height - keyboard.top)))
    }
  })
}

/**
 * Scrolls `scroll` so the top of `field` sits just below the ScrollView's top: Android doesn't bring
 * a focused field into view when the screen isn't shrunk for the keyboard. Give a multiline field a
 * `maxHeight`, so it fits above the keyboard and scrolls its text (and cursor) inside itself
 * instead of growing past the keyboard. `content` is a View wrapping the ScrollView's
 * content, `contentTop` its offset in the ScrollView (its `onLayout` y): the field is measured
 * against it, since React Native doesn't type the ScrollView's own content view.
 */
export function scrollToField(
  scroll: ScrollView | null,
  content: View | null,
  contentTop: number,
  field: TextInput | View | null,
) {
  if (!scroll || !content || !field) return
  field.measureLayout(content, (_x, y) =>
    scroll.scrollTo({ y: Math.max(0, contentTop + y - space.sm), animated: true }),
  )
}
