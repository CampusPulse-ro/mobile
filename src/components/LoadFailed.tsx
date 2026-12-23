import { useTranslation } from 'react-i18next'

import { useAccessEnd } from '@/campusVirtual/access'
import { AccessEnded } from '@/campusVirtual/AccessEnded'

import { Banner } from './Banner'
import { Button } from './Button'

/** Campus Virtual's part of a screen couldn't be loaded, and there is no copy: again, or why not. */
export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  if (useAccessEnd()) return <AccessEnded savedAt={null} />
  return (
    <Banner
      tone="error"
      title={t('activity.loadFailed')}
      action={<Button label={t('activity.retry')} variant="text" onPress={onRetry} />}
    >
      {t('activity.loadFailedAbout')}
    </Banner>
  )
}
