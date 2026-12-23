import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { useMe } from '@/auth/account'
import { UptNudge } from '@/auth/UptNudge'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'

import { ConnectProblemSheet } from './ConnectProblemSheet'
import { useCampusVirtual } from './useCampusVirtual'

/**
 * What a tab made of Campus Virtual shows while the student isn't connected to it: the UPT account
 * to add, or the connection to make (`about` says what it brings). `notice` is null when there is
 * nothing to do, and when the access has ended: then what was saved shows, under its own line
 * (`AccessEnded`). `sheet` goes at the end of the screen.
 */
export function useConnectNotice(about: string): { notice: ReactNode | null; sheet: ReactNode } {
  const { t } = useTranslation()
  const me = useMe()
  const campusVirtual = useCampusVirtual()
  const notice =
    me.data && me.data.uptLinked !== true ? (
      <UptNudge />
    ) : campusVirtual.state.status === 'disconnected' ? (
      <Banner
        tone="info"
        icon="linkOff"
        title={t('activity.notConnected')}
        action={
          <Button
            label={t('activity.connect')}
            variant="text"
            onPress={() => void campusVirtual.connect()}
          />
        }
      >
        {about}
      </Banner>
    ) : null
  return {
    notice,
    sheet: (
      <ConnectProblemSheet
        problem={campusVirtual.problem}
        onClose={campusVirtual.clearProblem}
        onConnect={() => void campusVirtual.connect()}
      />
    ),
  }
}
