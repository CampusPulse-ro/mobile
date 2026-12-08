import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, StyleSheet, View } from 'react-native'

import { ApiError } from '@/api/client'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { List, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar } from '@/components/Snackbar'
import { SwitchRow } from '@/components/Switch'
import { Text } from '@/components/Text'
import {
  DEFAULT_REMINDER_LEAD,
  getPushPermission,
  getReminderLead,
  REMINDER_LEADS,
  registerForPush,
  sendTestNotification,
  setReminderLead,
  type ReminderLead,
} from '@/push'
import { color, radius, space, type } from '@/theme'

const REMINDERS_KEY = ['me', 'reminders'] as const
const PERMISSION_KEY = ['push', 'permission'] as const

/**
 * Profile → Class reminders (the web's `Reminders`): on or off, and how long before each class.
 * The API sends them as push notifications; on a phone the footnote says what this phone does
 * with them (allowed, or off in Android's settings with a way there), and a test can be sent.
 */
export function RemindersSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const snack = useSnackbar()
  const permission = useQuery({ queryKey: PERMISSION_KEY, queryFn: getPushPermission })
  const lead = useQuery({ queryKey: REMINDERS_KEY, queryFn: getReminderLead })
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const on = lead.data !== null && lead.data !== undefined

  async function save(next: ReminderLead) {
    if (saving) return
    setSaving(true)
    const before = lead.data
    // Shown at once; put back if the server says no.
    queryClient.setQueryData(REMINDERS_KEY, next)
    try {
      if (next !== null) {
        // Turning reminders on is also asking for this phone's notifications. If this phone can't
        // register (no permission, Play services missing), the reminders are still saved: the
        // footnote says what this phone does.
        await registerForPush({ ask: true }).catch(() => undefined)
        await permission.refetch()
      }
      queryClient.setQueryData(REMINDERS_KEY, await setReminderLead(next))
    } catch {
      queryClient.setQueryData(REMINDERS_KEY, before)
      snack(t('profile.reminders.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  async function test() {
    setTesting(true)
    try {
      await registerForPush({ ask: false })
      const sent = await sendTestNotification()
      snack(sent > 0 ? t('push.testSent') : t('push.noDevices'))
    } catch (error) {
      snack(error instanceof ApiError && error.status === 429 ? t('push.wait') : t('push.failed'))
    } finally {
      setTesting(false)
    }
  }

  const phone =
    permission.data === 'granted'
      ? t('profile.reminders.phoneAllowed')
      : permission.data === 'denied'
        ? t('profile.reminders.phoneBlocked')
        : t('profile.reminders.phoneAsk')

  return (
    <>
      <SectionTitle>{t('profile.reminders.title')}</SectionTitle>
      {lead.isPending ? (
        <Skeleton style={styles.skeleton} />
      ) : lead.isError ? (
        <Banner
          tone="error"
          action={
            <Button
              label={t('profile.reminders.retry')}
              variant="text"
              size="sm"
              onPress={() => void lead.refetch()}
            />
          }
        >
          {t('profile.reminders.loadFailed')}
        </Banner>
      ) : (
        <List>
          <SwitchRow
            label={t('profile.reminders.classReminders')}
            supporting={
              on
                ? t('profile.reminders.onBody', { count: lead.data ?? 0 })
                : t('profile.reminders.offBody')
            }
            checked={on}
            onChange={(next) => void save(next ? (lead.data ?? DEFAULT_REMINDER_LEAD) : null)}
          />
          {on ? (
            <View style={styles.lead}>
              <Text style={[type.bodyL, styles.ink]}>{t('profile.reminders.howLong')}</Text>
              {/* Five choices don't fit one segmented row on a phone ("10 min" was cut): chips
                  that wrap, one selected. */}
              <View
                style={styles.chips}
                accessibilityRole="radiogroup"
                accessibilityLabel={t('profile.reminders.howLong')}
              >
                {REMINDER_LEADS.map((value) => (
                  <Chip
                    key={value}
                    kind="filter"
                    selected={lead.data === value}
                    label={
                      value === 60
                        ? t('profile.reminders.hour')
                        : t('profile.reminders.minutes', { count: value })
                    }
                    onPress={() => void save(value)}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </List>
      )}
      <View style={styles.footnote}>
        <Text style={[type.bodyS, styles.muted]}>{phone}</Text>
        {permission.data === 'denied' ? (
          <Button
            label={t('profile.reminders.openSettings')}
            variant="text"
            size="sm"
            icon="openInNew"
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
        {on && permission.data === 'granted' ? (
          <Button
            label={t('profile.reminders.test')}
            variant="text"
            size="sm"
            icon="notificationsActive"
            loading={testing}
            onPress={() => void test()}
          />
        ) : null}
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  skeleton: { height: 72, borderRadius: radius.lg },
  lead: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  footnote: {
    gap: space.xs,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    alignItems: 'flex-start',
  },
})
