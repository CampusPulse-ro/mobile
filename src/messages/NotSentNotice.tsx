import { useRouter } from 'expo-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { useSnackbar } from '@/components/Snackbar'

import { openChat } from './openChat'
import { onNotSent } from './outbox'

/** A message that didn't go once its conversation was closed: says so, and leads back to it. */
export function NotSentNotice() {
  const { t } = useTranslation()
  const router = useRouter()
  const snackbar = useSnackbar()
  useEffect(
    () =>
      onNotSent((to) => {
        if (openChat()?.key === to.key) return
        snackbar(t('msg.notSentTo', { name: to.name }), {
          label: t('msg.show'),
          onPress: () =>
            router.push({
              pathname: '/conversation/[id]',
              params: { id: to.conversationId ?? `dm-${to.userId}`, name: to.name },
            }),
        })
      }),
    [router, snackbar, t],
  )
  return null
}
