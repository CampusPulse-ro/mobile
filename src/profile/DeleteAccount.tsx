import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet } from 'react-native'

import { api, ApiError } from '@/api/client'
import { signOut } from '@/auth'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Text } from '@/components/Text'
import { color, type } from '@/theme'

/**
 * Profile → Delete account (the web's danger section): a row, then a dialog whose safe choice is
 * Cancel. `DELETE /me` removes the account on every device; this phone signs out with the reason.
 */
export function DeleteAccount() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function remove() {
    setBusy(true)
    setFailed(false)
    try {
      const result = await api.DELETE('/me')
      // 404: already gone (deleted elsewhere): what the student asked for.
      if (!result.response.ok && result.response.status !== 404) {
        throw new ApiError(result.response.status, result.error)
      }
      // DELETE /me removed every device with the account; just drop the tokens.
      await signOut('accountGone')
    } catch {
      setBusy(false)
      setFailed(true)
    }
  }

  return (
    <>
      <SectionTitle>{t('deleteAccount.button')}</SectionTitle>
      <List>
        <ListItem
          icon="delete"
          danger
          headline={t('deleteAccount.row')}
          supporting={t('deleteAccount.body')}
          onPress={() => {
            setFailed(false)
            setOpen(true)
          }}
        />
      </List>
      <Dialog
        open={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
        title={t('deleteAccount.confirmTitle')}
        icon="delete"
        busy={busy}
        actions={
          <>
            <Button
              label={t('deleteAccount.cancel')}
              variant="text"
              disabled={busy}
              onPress={() => setOpen(false)}
            />
            <Button
              label={t('deleteAccount.button')}
              variant="textDanger"
              loading={busy}
              onPress={() => void remove()}
            />
          </>
        }
      >
        <Text style={[type.bodyM, styles.muted]}>{t('deleteAccount.confirmBody')}</Text>
        {failed ? (
          <Text style={[type.bodyM, styles.error]} accessibilityLiveRegion="polite">
            {t('deleteAccount.failed')}
          </Text>
        ) : null}
      </Dialog>
    </>
  )
}

const styles = StyleSheet.create({
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
})
