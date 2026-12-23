import { useTranslation } from 'react-i18next'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { useDateTimeFormat } from '@/i18n/format'
import { useSavedWhen } from '@/i18n/savedWhen'

import { useAccessEnd } from './access'
import { ConnectProblemSheet } from './ConnectProblemSheet'
import { useCampusVirtual } from './useCampusVirtual'

/**
 * In place of data that can't be read any more, or above what was saved of it (`savedAt`): when the
 * access ended, from when the copy is, and the way to connect again (the web's
 * `CampusVirtualNotice`).
 */
export function AccessEnded({ savedAt }: { savedAt: number | null }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const savedWhen = useSavedWhen()
  const end = useAccessEnd()
  const { state, connect, problem, clearProblem } = useCampusVirtual()
  if (!end || (savedAt === null && !end.ready)) return null
  return (
    <>
      <Banner
        tone="warning"
        icon="cloudOff"
        action={
          <Button
            label={t('campusVirtual.notice.reconnect')}
            variant="text"
            loading={state.status === 'connecting'}
            onPress={() => void connect()}
          />
        }
      >
        {[
          end.at
            ? t('campusVirtual.notice.endedOn', { date: format.date(end.at) })
            : t('campusVirtual.notice.ended'),
          savedAt === null
            ? t('campusVirtual.notice.endedNothing')
            : t('campusVirtual.notice.endedSaved', { when: savedWhen(savedAt) }),
        ].join(' ')}
      </Banner>
      <ConnectProblemSheet
        problem={problem}
        onClose={clearProblem}
        onConnect={() => void connect()}
      />
    </>
  )
}
