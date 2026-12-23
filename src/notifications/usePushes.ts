import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { useRouter } from 'expo-router'
import { useEffect } from 'react'

import { openLink } from '@/components/openLink'
import { announcementsChanged } from '@/forums/api'
import { readLatest, refreshLists } from '@/messages/api'
import { openChat } from '@/messages/openChat'
import { isClassReminder, targetOfPush } from '@/push'

import { markNotificationsRead, refreshInbox } from './api'
import { destinationOf, stepNow } from './targets'

const STARTED_KEY = 'campuspulse.startedByPush'

/**
 * Whether the tap that started the app is a new one. Android keeps the intent that started the app:
 * when it ends the app in the background and the student comes back, the app starts with that
 * intent, and the same tap, again. Known by its push and when that was sent: the identifier alone
 * can be a tag that every message of a conversation shares.
 */
async function newStart({ notification }: Notifications.NotificationResponse) {
  const id = `${notification.request.identifier} ${notification.date}`
  const last = await AsyncStorage.getItem(STARTED_KEY).catch(() => null)
  if (last === id) return false
  await AsyncStorage.setItem(STARTED_KEY, id).catch(() => undefined)
  return true
}

/**
 * Pushes, once the signed-in app is up (`ready`). A tapped one opens what it is about (also when it
 * started the app) and is read in the inbox; a class reminder opens Today. One that arrives while
 * the app is open brings the screens it concerns up to date.
 */
export function usePushes(ready: boolean) {
  const router = useRouter()
  useEffect(() => {
    if (!ready) return
    const open = (response: Notifications.NotificationResponse) => {
      // Once: it would come back with the next start of this screen tree.
      Notifications.clearLastNotificationResponse()
      if (isClassReminder(response)) {
        router.replace('/')
        return
      }
      const { notification } = response
      const id = notification.request.content.data?.notificationId
      if (typeof id === 'string') void markNotificationsRead({ ids: [id] }).catch(() => undefined)
      const destination = destinationOf(targetOfPush(notification))
      if (destination === null) router.navigate('/notifications')
      else if ('web' in destination) openLink(destination.web)
      else if ('step' in destination)
        void stepNow(destination.step).then((href) => router.navigate(href))
      else router.navigate(destination.href)
    }
    const last = Notifications.getLastNotificationResponse()
    if (last) {
      Notifications.clearLastNotificationResponse()
      void newStart(last).then((isNew) => {
        if (isNew) open(last)
      })
    }
    const tapped = Notifications.addNotificationResponseReceivedListener(open)

    const arrived = Notifications.addNotificationReceivedListener((notification) => {
      const { kind } = notification.request.content.data ?? {}
      if (typeof kind !== 'string') return
      refreshInbox()
      if (kind === 'announcement') void announcementsChanged()
      if (kind !== 'message') return
      refreshLists()
      const chat = openChat()?.conversationId
      if (chat != null && targetOfPush(notification) === `conversation:${chat}`)
        void readLatest(chat).catch(() => undefined)
    })
    return () => {
      tapped.remove()
      arrived.remove()
    }
  }, [ready, router])
}
