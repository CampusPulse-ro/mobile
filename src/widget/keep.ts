/**
 * Keeps the home-screen widget right while the app runs: a new timetable, a class that starts or
 * ends, another language, and the moment the student leaves the app and sees it. With the app
 * closed Android asks for it every 30 minutes (`task.tsx`).
 */
import { AppState, Platform } from 'react-native'

import { onStored } from '@/api/queryClient'
import i18n from '@/i18n'

import { msToNextChange, nextClass } from './nextClass'
import { updateNextClassWidget } from './task'

export function keepWidgetCurrent(): () => void {
  if (Platform.OS !== 'android') return () => undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const drawIn = (ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => void draw(), ms)
  }
  const draw = async () => {
    await updateNextClassWidget()
    const wait = msToNextChange(await nextClass())
    if (!stopped) drawIn(wait + 1000)
  }
  // Several blocks of the timetable are written one after the other.
  const soon = () => drawIn(500)
  const stop = onStored((key) => {
    if (key[0] === 'me' && key[1] === 'timetable') soon()
  })
  const app = AppState.addEventListener('change', (state) => {
    if (state !== 'inactive') void draw()
  })
  i18n.on('languageChanged', soon)
  soon()
  return () => {
    stopped = true
    clearTimeout(timer)
    stop()
    app.remove()
    i18n.off('languageChanged', soon)
  }
}
