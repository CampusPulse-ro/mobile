import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError } from '@/api/client'
import { signOut } from '@/auth'
import { AccountCard } from '@/auth/AccountCard'
import { useCampusVirtual } from '@/campusVirtual/useCampusVirtual'
import { CampusVirtualCard } from '@/components/CampusVirtualCard'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { List, ListItem } from '@/components/List'
import { TopAppBar, BAR, useAppBarScroll } from '@/components/TopAppBar'
import { previewBuild } from '@/config'
import { Button, Heading, Muted } from '@/components/ui'
import { useLandingFade } from '@/flight/FlightHost'
import { useFlightScreen } from '@/flight/useFlightScreen'
import { color as m3 } from '@/theme'
import {
  DEFAULT_REMINDER_LEAD,
  getPushPermission,
  getReminderLead,
  REMINDER_LEADS,
  registerForPush,
  sendTestNotification,
  setReminderLead,
  unregisterPush,
  type ReminderLead,
} from '@/push'
import { color, radius, space } from '@/design/legacy'

export default function ProfileScreen() {
  const { t } = useTranslation()
  // One Campus Virtual connection for both cards: Account offers to connect it right after UPT
  // is linked, and its own card below shows the result.
  const campusVirtual = useCampusVirtual()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  // Profile grows out of the avatar and goes back into it (the Flight layer).
  const flight = useFlightScreen('account', m3.primaryFixedDim)
  const body = useLandingFade()
  const bar = useAppBarScroll()
  return (
    <View style={styles.screen}>
      <Animated.View style={[styles.screen, body]}>
        <Animated.ScrollView
          onScroll={bar.onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xl },
          ]}
        >
          <AccountCard campusVirtual={campusVirtual} onSignOut={() => void signOutHere()} />
          <RemindersCard />
          <CampusVirtualCard campusVirtual={campusVirtual} />
          <Muted>{t('profile.language')}</Muted>
          <LanguageSwitch />
          <DeleteAccount />
          {previewBuild ? (
            <List>
              <ListItem
                icon="extension"
                headline={t('design.open')}
                supporting={t('design.openAbout')}
                chevron
                onPress={() => router.push('/profile/design')}
              />
              <ListItem
                icon="extension"
                headline={t('nativeCheck.open')}
                supporting={t('nativeCheck.openAbout')}
                chevron
                onPress={() => router.push('/profile/native')}
              />
            </List>
          ) : null}
        </Animated.ScrollView>
      </Animated.View>
      <TopAppBar
        title={t('profile.title')}
        scrollY={bar.scrollY}
        onBack={() => void flight.close()}
        backLabel={t('nav.back')}
      />
    </View>
  )
}

/** Signing out forgets this phone for push first, while the token still works; then the session. */
async function signOutHere() {
  await unregisterPush()
  await signOut()
}

/** Class reminders: allow notifications for this phone, and a test send through our server. */
function RemindersCard() {
  const { t } = useTranslation()
  const permission = useQuery({ queryKey: ['push', 'permission'], queryFn: getPushPermission })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const on = permission.data === 'granted'
  const queryClient = useQueryClient()

  async function turnOn() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await registerForPush({ ask: true })
      if (result !== 'granted') setMessage(t('push.blocked'))
      // Allowing notifications is what the student asked for: reminders come with it.
      else if ((await getReminderLead()) === null) {
        queryClient.setQueryData(REMINDERS_KEY, await setReminderLead(DEFAULT_REMINDER_LEAD))
      }
      await permission.refetch()
    } catch {
      setMessage(t('push.failed'))
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    setBusy(true)
    setMessage(null)
    try {
      await registerForPush({ ask: false })
      const sent = await sendTestNotification()
      setMessage(sent > 0 ? t('push.testSent') : t('push.noDevices'))
    } catch (error) {
      setMessage(
        error instanceof ApiError && error.status === 429 ? t('push.wait') : t('push.failed'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.card}>
      <Heading>{t('push.title')}</Heading>
      <Muted>{on ? t('push.on') : t('push.about')}</Muted>
      {on ? <ReminderLeadChoice /> : null}
      {on ? (
        <Button
          label={t('push.test')}
          variant="secondary"
          busy={busy}
          onPress={() => void test()}
        />
      ) : (
        <Button label={t('push.turnOn')} busy={busy} onPress={() => void turnOn()} />
      )}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  )
}

const REMINDERS_KEY = ['me', 'reminders'] as const

/** How long before each class the API sends a reminder: Off, 5, 10, 15, 30 or 60 minutes. */
function ReminderLeadChoice() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const lead = useQuery({ queryKey: REMINDERS_KEY, queryFn: getReminderLead })
  const [saving, setSaving] = useState<ReminderLead | 'none'>('none')
  const [failed, setFailed] = useState(false)

  async function choose(value: ReminderLead) {
    if (saving !== 'none' || value === lead.data) return
    setSaving(value)
    setFailed(false)
    try {
      queryClient.setQueryData(REMINDERS_KEY, await setReminderLead(value))
    } catch {
      setFailed(true)
    } finally {
      setSaving('none')
    }
  }

  const options: ReminderLead[] = [null, ...REMINDER_LEADS]
  return (
    <View style={styles.leadBlock}>
      <Text style={styles.leadLabel}>{t('push.leadLabel')}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('push.leadLabel')}
        style={styles.leadRow}
      >
        {options.map((value) => {
          const selected = lead.data !== undefined && lead.data === value
          const label = value === null ? t('push.leadOff') : t('push.leadMinutes', { n: value })
          return (
            <Pressable
              key={String(value)}
              accessibilityRole="radio"
              // Its label, so Android doesn't keep reading "busy" after a save (see `Button`).
              accessibilityLabel={label}
              accessibilityState={{
                checked: selected,
                busy: saving === value,
                disabled: lead.isPending,
              }}
              disabled={lead.isPending}
              onPress={() => void choose(value)}
              style={[styles.leadOption, selected && styles.leadSelected]}
            >
              <Text style={[styles.leadText, selected && styles.leadTextSelected]}>{label}</Text>
            </Pressable>
          )
        })}
      </View>
      <Muted>
        {lead.data === null || lead.data === undefined
          ? t('push.leadOffAbout')
          : t('push.leadAbout', { n: lead.data })}
      </Muted>
      {failed || lead.isError ? <Text style={styles.message}>{t('push.failed')}</Text> : null}
    </View>
  )
}

/** `DELETE /me` after a confirmation whose default is Cancel; then signed out with the reason. */
function DeleteAccount() {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)

  async function remove() {
    setBusy(true)
    try {
      const result = await api.DELETE('/me')
      // 404: already gone (deleted elsewhere): what the student asked for, and the session has
      // already signed out with that reason.
      if (!result.response.ok && result.response.status !== 404) {
        throw new ApiError(result.response.status, result.error)
      }
      // DELETE /me removed every device with the account; just drop the tokens.
      await signOut('accountGone')
    } catch {
      setBusy(false)
      Alert.alert(t('deleteAccount.failedTitle'), t('deleteAccount.failed'))
    }
  }

  function confirm() {
    Alert.alert(t('deleteAccount.title'), t('deleteAccount.confirm'), [
      { text: t('deleteAccount.cancel'), style: 'cancel', isPreferred: true },
      { text: t('deleteAccount.delete'), style: 'destructive', onPress: () => void remove() },
    ])
  }

  return (
    <View style={styles.danger}>
      <Muted>{t('deleteAccount.about')}</Muted>
      <Button label={t('deleteAccount.button')} variant="secondary" busy={busy} onPress={confirm} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: m3.surface },
  content: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  card: {
    backgroundColor: color.raised,
    borderColor: color.line,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.lg,
    gap: space.md,
  },
  message: { color: color.ink, fontSize: 15 },
  leadBlock: { gap: space.sm },
  leadLabel: { color: color.ink, fontSize: 15, fontWeight: '600' },
  leadRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  leadOption: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: space.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.page,
  },
  leadSelected: { borderColor: color.accent },
  leadText: { color: color.inkSoft, fontSize: 15 },
  leadTextSelected: { color: color.ink, fontWeight: '600' },
  danger: { marginTop: space.xl, gap: space.sm },
})
