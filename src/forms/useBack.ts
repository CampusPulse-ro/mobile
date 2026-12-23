import { useIsFocused } from 'expo-router'
import { useEffect, useEffectEvent } from 'react'
import { BackHandler } from 'react-native'

/** Android's Back, while this screen is in front, does `onBack` instead of closing it. */
export function useBack(onBack: () => void) {
  const focused = useIsFocused()
  const back = useEffectEvent(onBack)
  useEffect(() => {
    if (!focused) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back()
      return true
    })
    return () => subscription.remove()
  }, [focused])
}
