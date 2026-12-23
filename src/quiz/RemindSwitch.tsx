import AsyncStorage from '@react-native-async-storage/async-storage'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useCampusVirtualStatus } from '@/campusVirtual/api'
import { useSnackbar } from '@/components/Snackbar'
import { SwitchRow } from '@/components/Switch'
import { useDateTimeFormat } from '@/i18n/format'
import { useNotificationSettings } from '@/notifications/api'
import { registerForPush } from '@/push'
import { usePushPermission } from '@/push/permission'

import { unwatchOpening, watchOpening, watchRefusalOf, type WatchKind } from './api'

const ms = (at: string | null | undefined) => (at ? Date.parse(at) : null)

const OFF_KEY = 'campuspulse.remindOff'
const offList = async () => {
  const saved = await AsyncStorage.getItem(OFF_KEY).catch(() => null)
  return saved ? (JSON.parse(saved) as number[]) : []
}

/** Whether the student turned the reminder off for this one: it isn't turned on again by itself. */
export const turnedOff = async (cmid: number) => (await offList()).includes(cmid)

async function rememberOff(cmid: number, off: boolean) {
  const list = (await offList()).filter((id) => id !== cmid)
  await AsyncStorage.setItem(
    OFF_KEY,
    JSON.stringify(off ? [...list, cmid].slice(-200) : list),
  ).catch(() => undefined)
}

/** Sign-out: another student decides for themselves. */
export const forgetRemindOff = () => void AsyncStorage.removeItem(OFF_KEY).catch(() => undefined)

/**
 * "Remind me" while something hasn't opened (`mobile-d/05` §5.1): a quiz 10 minutes before and when
 * it opens, a sign-up when it opens, as a push. Turning it on also asks for this phone's
 * notifications; the line under it says when they are off, here or in Profile. CampusPulse's own
 * data, nothing on Campus Virtual, so it asks nothing. `onOpen`: it is open already, read it again.
 */
export function RemindSwitch({
  cmid,
  kind,
  watched,
  opensAt,
  onOpen,
}: {
  cmid: number
  kind: WatchKind
  watched: boolean
  /** When it opens (ms). */
  opensAt: number | null
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const settings = useNotificationSettings()
  const permission = usePushPermission()
  const format = useDateTimeFormat()
  const until = ms(useCampusVirtualStatus().data?.expiresAt)
  const [pending, setPending] = useState<boolean | null>(null)
  const set = async (on: boolean) => {
    if (pending !== null) return
    setPending(on)
    try {
      if (on) {
        await registerForPush({ ask: true }).catch(() => undefined)
        await watchOpening(cmid, kind)
      } else await unwatchOpening(cmid, kind)
      await rememberOff(cmid, !on)
    } catch (error) {
      const refusal = watchRefusalOf(error)
      snackbar(refusal ? t(`remind.refused.${refusal}`) : t('remind.failed'))
      if (refusal === 'open' || refusal === 'closed') onOpen()
    }
    setPending(null)
  }
  return (
    <SwitchRow
      icon="notificationsActive"
      label={t(kind === 'quizOpens' ? 'remind.quiz' : 'remind.signup')}
      supporting={
        // The reminder comes from Campus Virtual's own data.
        (pending ?? watched) && until !== null && opensAt !== null && opensAt >= until
          ? t('remind.accessEnds', { date: format.date(until) })
          : settings.data?.reminders === false
            ? t('remind.pushOff')
            : permission === 'blocked'
              ? t('notif.off')
              : t('remind.here')
      }
      checked={pending ?? watched}
      onChange={(on) => void set(on)}
    />
  )
}
