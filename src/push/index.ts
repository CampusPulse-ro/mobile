/**
 * Push notifications: the Android channels, the phone's Expo push token, registered with our API
 * (`POST /me/devices`), and the test send. The API's README, "Push notifications", says when clients register: on every launch
 * once allowed, after `POST /me`, when the token changes and when the student changes the app's language
 * (the notifications come in it); and to unregister on sign-out.
 */
import Constants from 'expo-constants'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

import { api, unwrap } from '@/api/client'
import i18n, { currentLanguage } from '@/i18n'
import { openChat } from '@/messages/openChat'

/** What a push is about, as our API sends it (`data`). */
export const targetOfPush = (notification: Notifications.Notification): string | null => {
  const target = notification.request.content.data?.target
  return typeof target === 'string' && target !== '' ? target : null
}

// Shown while the app is open too (the test one, a reminder, a grade), except a message in the
// conversation on the screen: it appears there.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const chat = openChat()?.conversationId
    const target = targetOfPush(notification)
    const seen = chat != null && target === `conversation:${chat}`
    // The latest message takes the place of the one before it, as Android does by itself (the push's
    // tag) while the app is closed.
    if (target?.startsWith('conversation:')) await dismissAbout(target)
    return {
      shouldShowBanner: !seen,
      shouldShowList: !seen,
      shouldPlaySound: !seen,
      shouldSetBadge: false,
    }
  },
})

export type PushPermission = 'granted' | 'denied' | 'undetermined'

export async function getPushPermission(): Promise<PushPermission> {
  const { status } = await Notifications.getPermissionsAsync()
  return status
}

/**
 * The Android channels, one per kind of push, so each has its own sound and importance in Android's
 * settings. Their ids are the API's (`PushChannels`): it names one only to a phone that listed it.
 * `default` carries class reminders since the first version; an id can't be renamed without losing
 * what the student set for it.
 */
const { HIGH, DEFAULT } = Notifications.AndroidImportance
const CHANNELS = [
  { id: 'default', name: 'reminders', importance: HIGH, hidden: false },
  { id: 'messages', name: 'messages', importance: HIGH, hidden: true },
  { id: 'grades', name: 'grades', importance: DEFAULT, hidden: true },
  { id: 'courses', name: 'courses', importance: DEFAULT, hidden: false },
  { id: 'campus-virtual', name: 'campusVirtual', importance: DEFAULT, hidden: false },
  { id: 'activity-reminders', name: 'activityReminders', importance: HIGH, hidden: false },
] as const

/** Creates the channels, or renames them after the app's language changed. Answers their ids. */
export async function makeChannels(): Promise<string[]> {
  if (Platform.OS !== 'android') return []
  for (const { id, name, importance, hidden } of CHANNELS)
    await Notifications.setNotificationChannelAsync(id, {
      name: i18n.t(`push.channel.${name}`),
      importance,
      // Who wrote and what, or a grade, only once the phone is unlocked.
      lockscreenVisibility: hidden
        ? Notifications.AndroidNotificationVisibility.PRIVATE
        : Notifications.AndroidNotificationVisibility.PUBLIC,
    })
  return CHANNELS.map((channel) => channel.id)
}

// Their names follow the app's language.
i18n.on('languageChanged', () => void makeChannels().catch(() => undefined))

async function expoPushToken(): Promise<string> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId })
  return data
}

/** Registers this phone with our API; asks for permission first when `ask` is set. */
export async function registerForPush({ ask }: { ask: boolean }): Promise<PushPermission> {
  if (!Device.isDevice || (Platform.OS !== 'android' && Platform.OS !== 'ios')) return 'denied'
  let permission = await getPushPermission()
  if (permission !== 'granted' && ask) {
    permission = (await Notifications.requestPermissionsAsync()).status
  }
  if (permission !== 'granted') return permission
  // The last session's end first: it would take this one's token with it. Not for ever, though.
  await Promise.race([leaving, new Promise((resolve) => setTimeout(resolve, 10_000))])
  await AsyncStorage.removeItem(LEAVING).catch(() => undefined)
  // Before the token: Android shows nothing on a channel that isn't there.
  const channels = await makeChannels()
  const token = await expoPushToken()
  const language = currentLanguage()
  unwrap(
    await api.POST('/me/devices', { body: { token, platform: Platform.OS, channels, language } }),
  )
  return permission
}

/** Set while this phone still has to stop getting what is sent to a session that is over. */
const LEAVING = 'push.leaving'
let leaving: Promise<void> = Promise.resolve()

/**
 * A session ended: this phone gets nothing more for it. Our API forgets it with the session; Google's
 * service forgets it here, so what is sent before that reaches nobody. Without a connection the
 * second part is done when there is one (`finishLeavingPush`). Never throws.
 */
export function leavePush(): Promise<void> {
  leaving = leaving
    .then(async () => {
      // What was shown to this student isn't for the next one.
      await Notifications.dismissAllNotificationsAsync().catch(() => undefined)
      await AsyncStorage.setItem(LEAVING, '1')
      await Notifications.unregisterForNotificationsAsync()
      await AsyncStorage.removeItem(LEAVING)
    })
    .catch(() => undefined)
  return leaving
}

/** What is left of that, at start and once there is a connection. */
export async function finishLeavingPush(): Promise<void> {
  if ((await AsyncStorage.getItem(LEAVING).catch(() => null)) !== null) await leavePush()
}

/** Takes away the notifications shown about something the student is looking at now. */
export async function dismissAbout(target: string): Promise<void> {
  const shown = await Notifications.getPresentedNotificationsAsync().catch(() => [])
  // One that Android showed itself, while the app was closed, has only its tag to go by.
  const tag = `tag=${encodeURIComponent(target)}&`
  for (const notification of shown)
    if (targetOfPush(notification) === target || notification.request.identifier.includes(tag))
      await Notifications.dismissNotificationAsync(notification.request.identifier).catch(
        () => undefined,
      )
}

/** `POST /me/notifications/test`: how many devices the push service accepted it for. */
export async function sendTestNotification(): Promise<number> {
  return unwrap(await api.POST('/me/notifications/test')).sent
}

// --- class reminders (the API sends them: GET/PUT /me/reminders) ---

/** The lead times the API accepts, in minutes; null is off. */
export const REMINDER_LEADS = [5, 10, 15, 30, 60] as const
export type ReminderLead = (typeof REMINDER_LEADS)[number] | null

/** The lead a student gets when they first allow notifications. */
export const DEFAULT_REMINDER_LEAD: ReminderLead = 15

export async function getReminderLead(): Promise<ReminderLead> {
  const { minutesBefore } = unwrap(await api.GET('/me/reminders'))
  return (REMINDER_LEADS as readonly number[]).includes(minutesBefore ?? -1)
    ? (minutesBefore as ReminderLead)
    : null
}

export async function setReminderLead(lead: ReminderLead): Promise<ReminderLead> {
  const { minutesBefore } = unwrap(
    await api.PUT('/me/reminders', { body: { minutesBefore: lead } }),
  )
  return (minutesBefore ?? null) as ReminderLead
}

/** Whether a tapped notification is a class reminder (its data says so). */
export function isClassReminder(response: Notifications.NotificationResponse | null): boolean {
  return response?.notification.request.content.data?.type === 'classReminder'
}
