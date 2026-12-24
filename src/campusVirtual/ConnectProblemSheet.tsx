import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { uptIdentity, useLinkUpt, useMe } from '@/auth/account'
import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { Sheet } from '@/components/Sheet'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import { signOutOfCampusVirtual } from './connect'
import type { ConnectProblem } from './problems'

/** What the sheet offers for each problem: link UPT, sign out of Campus Virtual, or try again. */
const AGAIN: ConnectProblem[] = [
  'token-invalid',
  'malformed',
  'site-mismatch',
  'moodle-error',
  'unknown',
]

/**
 * Why connecting Campus Virtual didn't work, as the web's callback states (`campusVirtual.
 * callback.problems.*`), with what to do next: link UPT first, sign out of the Campus Virtual
 * account that isn't the linked one, connect again, or try again later.
 */
export function ConnectProblemSheet({
  problem,
  onClose,
  onConnect,
}: {
  problem: ConnectProblem | null
  onClose: () => void
  onConnect: () => void
}) {
  const { t } = useTranslation()
  const me = useMe()
  const link = useLinkUpt()
  const uptEmail = uptIdentity(me.data)?.email ?? null
  const shown = problem ?? 'unknown'
  const body =
    shown === 'wrong-account' && uptEmail
      ? t('campusVirtual.callback.problems.wrong-account.bodyEmail', { email: uptEmail })
      : t(`campusVirtual.callback.problems.${shown}.body`)

  const again = () => {
    onClose()
    onConnect()
  }

  let actions
  if (shown === 'needs-upt') {
    actions = (
      <Button
        label={t('campusVirtual.callback.linkUpt')}
        icon="school"
        loading={link.isPending}
        onPress={() =>
          link.mutate(undefined, {
            onSuccess: (linked) => {
              // Its screen is over this one.
              if (linked === 'code') onClose()
              else if (linked) again()
            },
          })
        }
      />
    )
  } else if (shown === 'wrong-account') {
    actions = (
      <>
        <Button
          label={t('campusVirtual.callback.signOutOfCampusVirtual')}
          icon="logout"
          onPress={() => void signOutOfCampusVirtual()}
        />
        <Button label={t('campusVirtual.callback.connectAgain')} variant="tonal" onPress={again} />
      </>
    )
  } else if (AGAIN.includes(shown)) {
    actions = <Button label={t('campusVirtual.callback.connectAgain')} onPress={again} />
  } else {
    actions = <Button label={t('campusVirtual.callback.tryAgain')} onPress={again} />
  }

  return (
    <Sheet open={problem !== null} onClose={onClose} closeLabel={t('common.close')}>
      <View style={styles.body}>
        <Icon name="error" size={32} color={color.error} />
        <Text accessibilityRole="header" style={[type.headlineS, styles.ink]}>
          {t(`campusVirtual.callback.problems.${shown}.title`)}
        </Text>
        <Text style={[type.bodyL, styles.muted]}>{body}</Text>
        <View style={styles.actions}>
          {actions}
          <Button label={t('campusVirtual.callback.back')} variant="text" onPress={onClose} />
        </View>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { gap: space.md, paddingHorizontal: space.xl, paddingBottom: space.xl },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  actions: { gap: space.sm, marginTop: space.sm },
})
