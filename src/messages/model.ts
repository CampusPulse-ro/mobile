import { useTranslation } from 'react-i18next'

import { shortCodeOf } from '@/activity/course'
import { useDateTimeFormat } from '@/i18n/format'
import { daysFrom } from '@/shared/timetable/dates'
import { campusToday } from '@/timetable/dates'

import type { Conversation, Message, Person } from './api'

const dayOf = (ms: number) => campusToday(new Date(ms))

/** The other person of a private conversation (Moodle lists the others only). */
export const otherOf = (conversation: Conversation): Person | null =>
  conversation.kind === 'private' ? (conversation.members[0] ?? null) : null

/**
 * What a conversation's draft and unsent messages are kept under: the person for a private one (it
 * exists before the first message), else the conversation.
 */
export const chatKeyOf = (conversation: Conversation) => {
  const other = otherOf(conversation)
  return other ? personChatKey(other.id) : `conv-${conversation.id}`
}
export const personChatKey = (userId: string) => `dm-${userId}`

/** "DSA, STQ": the student's courses a person teaches, by their short codes. */
const staffCodes = (person: Person) =>
  person.staffIn.map((shortName) => shortCodeOf({ shortName, fullName: shortName })).join(', ')

/** A conversation's name: the person's, the group's, or "Notes to self". */
export function useConversationName() {
  const { t } = useTranslation()
  return (conversation: Conversation) =>
    conversation.kind === 'self' ? t('msg.notesToSelf') : conversation.title || t('msg.untitled')
}

/** Who a person is to the student ("Teaches DSA"), or null. */
export function usePersonLine() {
  const { t } = useTranslation()
  return (person: Person): string | null =>
    person.staffIn.length > 0 ? t('msg.teaches', { courses: staffCodes(person) }) : null
}

/** What a row or a header says under the name: who they are to the student, or the group's size. */
export function useContextLine() {
  const { t } = useTranslation()
  const personLine = usePersonLine()
  return (conversation: Conversation): string | null => {
    if (conversation.kind === 'group') return t('msg.members', { count: conversation.memberCount })
    if (conversation.kind === 'self') return t('msg.selfShort')
    const other = otherOf(conversation)
    return (other && personLine(other)) ?? conversation.subtitle
  }
}

/** "09:12" today, "Mon" this week, "8 Dec" before: a row's time. */
export function useRowTime() {
  const format = useDateTimeFormat()
  return (at: number, now: number) => {
    const days = daysFrom(dayOf(at), dayOf(now))
    if (days <= 0) return format.time(at)
    if (days < 7) return format.weekdayShort(at)
    return format.custom(at, { day: 'numeric', month: 'short' })
  }
}

/** "Today", "Yesterday", "Tue 8 Dec": a day divider. */
export function useDayLabel() {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  return (at: number, now: number) => {
    const days = daysFrom(dayOf(at), dayOf(now))
    if (days === 0) return t('msg.today')
    if (days === 1) return t('msg.yesterday')
    return format.custom(at, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(dayOf(at).slice(0, 4) === dayOf(now).slice(0, 4) ? {} : { year: 'numeric' }),
    })
  }
}

/** One line of a conversation on the screen, oldest first. */
export type Row =
  | { kind: 'start'; key: string }
  | { kind: 'day'; key: string; at: number }
  | { kind: 'new'; key: string }
  | {
      kind: 'message'
      key: string
      message: Message
      at: number
      /** The first and last of its run: messages from one person within 5 minutes of each other. */
      first: boolean
      last: boolean
    }

const RUN_GAP_MS = 5 * 60_000
const timeOf = (message: Message) => (message.sentAt ? Date.parse(message.sentAt) : 0)

/** The messages as rows: a chip per campus day, the New line before `newFrom`, runs marked. */
export function rowsOf(messages: Message[], newFrom: string | null, complete: boolean): Row[] {
  const rows: Row[] = complete && messages.length > 0 ? [{ kind: 'start', key: 'start' }] : []
  for (const [i, message] of messages.entries()) {
    const at = timeOf(message)
    const before = messages[i - 1]
    const after = messages[i + 1]
    const newDay = !before || dayOf(timeOf(before)) !== dayOf(at)
    if (newDay) rows.push({ kind: 'day', key: `day-${dayOf(at)}`, at })
    if (message.id === newFrom) rows.push({ kind: 'new', key: 'new' })
    const joins = (a: Message, b: Message) =>
      a.authorId === b.authorId &&
      timeOf(b) - timeOf(a) <= RUN_GAP_MS &&
      dayOf(timeOf(a)) === dayOf(timeOf(b)) &&
      b.id !== newFrom
    rows.push({
      kind: 'message',
      key: message.id,
      message,
      at,
      first: !before || !joins(before, message),
      last: !after || !joins(message, after),
    })
  }
  return rows
}

/**
 * Where the New line goes: the first of the last `count` messages from others, up to `until` (the
 * newest one when they were counted). Null while that one isn't loaded yet (`complete`: they all are).
 */
export function firstUnread(
  messages: Message[],
  count: number,
  until: string,
  complete: boolean,
): string | null {
  const end = messages.findIndex((message) => message.id === until)
  const theirs = messages.slice(0, end + 1).filter((message) => !message.own)
  return (theirs[theirs.length - count] ?? (complete ? theirs[0] : undefined))?.id ?? null
}
