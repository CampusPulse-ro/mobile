import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { useSnackbar } from '@/components/Snackbar'
import { haptic } from '@/design/haptics'

import {
  deleteConversation,
  sendContactRequest,
  setBlocked,
  type Conversation,
  type Person,
} from './api'

export type Confirming = 'block' | 'unblock' | 'request' | 'delete'

/** What asks first in a conversation: Block, Unblock, a contact request, and Delete (twice). */
export function ConfirmDialog({
  what,
  conversation,
  other,
  name,
  onClose,
  onDone,
}: {
  what: Confirming | null
  conversation: Conversation | null
  other: Person | null
  name: string
  onClose: () => void
  onDone: (what: Confirming) => void
}) {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  // The last question stays while the dialog closes.
  const [asked, setAsked] = useState<Confirming>('delete')
  const [step, setStep] = useState<1 | 2>(1)
  const [busy, setBusy] = useState(false)
  if (what && what !== asked) {
    setAsked(what)
    setStep(1)
  }
  const close = () => {
    onClose()
    setTimeout(() => setStep(1), 300)
  }

  const act = async () => {
    if (asked === 'delete' && step === 1) return setStep(2)
    setBusy(true)
    try {
      if (asked === 'delete' && conversation) {
        await deleteConversation(conversation.id)
        snackbar(t('msg.deleted'))
      } else if (asked === 'request' && other) {
        await sendContactRequest(other.id)
        snackbar(t('msg.requestSent'))
      } else if (other) {
        const after = await setBlocked(other.id, asked === 'block')
        // Moodle answers yes but doesn't block those who may message anyone (teaching staff).
        snackbar(
          asked === 'unblock'
            ? t('msg.unblocked')
            : t(after.person.blocked ? 'msg.blocked' : 'msg.cantBlock', { name }),
        )
      }
      haptic('success')
      onDone(asked)
    } catch {
      snackbar(t('msg.failed'))
      haptic('reject')
    } finally {
      setBusy(false)
      close()
    }
  }

  const danger = asked === 'delete' || asked === 'block'
  const words = {
    delete:
      step === 2
        ? [t('msg.deleteSure'), t('msg.deleteFinal'), t('msg.delete')]
        : [
            t('msg.deleteTitle'),
            conversation?.kind === 'private'
              ? t('msg.deleteBody', { name })
              : conversation?.kind === 'self'
                ? t('msg.deleteBodySelf')
                : t('msg.deleteBodyGroup'),
            t('msg.continue'),
          ],
    block: [t('msg.blockTitle', { name }), t('msg.blockBody'), t('msg.block')],
    unblock: [t('msg.unblockTitle', { name }), t('msg.unblockBody'), t('msg.unblock')],
    request: [t('msg.requestTitle', { name }), t('msg.requestBody'), t('msg.sendRequest')],
  }[asked]
  return (
    <Dialog
      open={what !== null}
      onClose={close}
      busy={busy}
      icon={asked === 'delete' ? 'delete' : asked === 'request' ? 'personAdd' : 'block'}
      title={words[0]}
      actions={
        <>
          <Button label={t('msg.cancel')} variant="text" disabled={busy} onPress={close} />
          <Button
            label={words[2]}
            variant={danger ? 'textDanger' : 'text'}
            loading={busy}
            onPress={() => void act()}
          />
        </>
      }
    >
      {words[1]}
    </Dialog>
  )
}
