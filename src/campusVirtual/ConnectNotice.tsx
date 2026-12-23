import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { useMe } from '@/auth/account'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'

import { ConnectProblemSheet } from './ConnectProblemSheet'
import { useCampusVirtual } from './useCampusVirtual'

/**
 * What a tab made of Campus Virtual shows while the student isn't connected to it: the UPT account
 * to link first (`link` says why; it can't be closed, or the tab would be empty), or the connection
 * to make (`about` says what it brings). `notice` is null when there is
 * nothing to do, and when the access has ended: then what was saved shows, under its own line
 * (`AccessEnded`). `sheet` goes at the end of the screen.
 */
export function useConnectNotice({ link, about }: { link: string; about: string }): {
  notice: ReactNode | null
  sheet: ReactNode
} {
  const { t } = useTranslation()
  const router = useRouter()
  const me = useMe()
  const campusVirtual = useCampusVirtual()
  const notice =
    me.data && me.data.uptLinked !== true ? (
      <Banner
        icon="school"
        action={
          <Button
            label={t('nudge.link')}
            variant="text"
            accessibilityHint={t('nudge.linkHint')}
            onPress={() => router.navigate('/profile')}
          />
        }
      >
        {link}
      </Banner>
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
