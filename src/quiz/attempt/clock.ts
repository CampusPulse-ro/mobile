import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Now, moved by `offset` (onto the server's clock), told every second (or `every` ms) while `ticking`. */
export function useSeconds(offset: number, ticking: boolean, every = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!ticking) return
    const tick = () => setNow(Date.now())
    const first = setTimeout(tick, 0)
    const timer = setInterval(tick, every)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [ticking, every])
  return now + offset
}

const two = (n: number) => String(n).padStart(2, '0')

/** "08:41", "1:08:41": what is left, always with its seconds. */
export function countdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(seconds / 3600)
  const rest = `${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`
  return h > 0 ? `${h}:${rest}` : rest
}

/** The same for TalkBack, in minutes: it isn't read again every second. */
export function useLeftSpoken() {
  const { t } = useTranslation()
  return (ms: number) =>
    ms < 60_000
      ? t('quiz.lessThanMinute')
      : t('quiz.minutesLeft', { count: Math.floor(ms / 60_000) })
}
