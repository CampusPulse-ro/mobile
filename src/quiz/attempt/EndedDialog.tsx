import { usePathname, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'

import { forgetEnded, useEnded, type EndedAttempt } from './ended'

/**
 * An attempt that ended while its screen wasn't there, most of all when Android had closed the app:
 * that it was submitted, or that it doesn't count, and which answers may be missing. The quiz's own
 * screen says it by itself.
 */
export function EndedDialog() {
  const { t } = useTranslation()
  const router = useRouter()
  const pathname = usePathname()
  const ended = useEnded()
  const onScreen =
    ended !== null &&
    (pathname === `/activity/${ended.cmid}` || pathname.startsWith(`/quiz/${ended.cmid}/`))
  useEffect(() => {
    if (onScreen) forgetEnded(ended.cmid)
  }, [onScreen, ended])
  // What it says stays while it closes.
  const [last, setLast] = useState<EndedAttempt | null>(null)
  if (ended && !onScreen && ended !== last) setLast(ended)
  if (!last) return null

  const numbers = last.missing.map((one) => one.number).filter((number) => number !== null)
  const counts = last.state === 'finished'
  return (
    <Dialog
      open={ended !== null && !onScreen}
      onClose={() => forgetEnded(last.cmid)}
      icon={counts && last.missing.length === 0 ? 'taskAlt' : 'warning'}
      title={t(counts ? 'quiz.ended.submitted' : 'quiz.ended.abandoned')}
      actions={
        <>
          <Button label={t('common.close')} variant="text" onPress={() => forgetEnded(last.cmid)} />
          <Button
            label={t('quiz.ended.open')}
            variant="text"
            onPress={() => {
              forgetEnded(last.cmid)
              router.push({
                pathname: '/activity/[cmid]',
                params: { cmid: String(last.cmid) },
              })
            }}
          />
        </>
      }
    >
      {[
        t(counts ? 'quiz.ended.away' : 'quiz.ended.awayAbandoned', { name: last.name }),
        last.missing.length === 0
          ? counts
            ? t('quiz.ended.allIn')
            : null
          : numbers.length === last.missing.length
            ? t('quiz.ended.missing', { count: numbers.length, numbers: numbers.join(', ') })
            : t('quiz.ended.missingSome'),
        last.missing.length > 0 ? t('quiz.ended.kept') : null,
      ]
        .filter(Boolean)
        .join(' ')}
    </Dialog>
  )
}
