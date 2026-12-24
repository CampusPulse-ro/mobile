/**
 * Messages on their way (`mobile-d/05` §5.3): shown at once, sent in order, and never lost. They are
 * kept beside the app's own files until Campus Virtual has them, so leaving the conversation or
 * closing the app loses nothing; one that didn't go says so, with Try again.
 *
 * A message is never sent twice: after a request without an answer (`fateOf`) the
 * conversation is read again before it is called not sent, and once more before it is sent again.
 */
import { onlineManager } from '@tanstack/react-query'
import { File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'

import { sameWords } from '@/activity/html'
import { fateOf, tooManyUntil, turnedDown } from '@/api/client'
import { serverNow } from '@/api/serverTime'
import { haptic } from '@/design/haptics'

import {
  conversationIdOf,
  knownMessages,
  readLatest,
  refreshLists,
  sendMessage,
  startConversation,
  type Message,
} from './api'

export interface Pending {
  id: string
  text: string
  /** Sending, or not sent: refused, or it never arrived. */
  state: 'sending' | 'failed'
  /** It may have arrived, or may still: look before it is sent again. */
  unsure: boolean
  /** Campus Virtual couldn't be read to say. */
  unread: boolean
  /** Campus Virtual's own words, when it refused. */
  refused: boolean
  /** Too many at once: it can go after this (ms). */
  until?: number | null
  /**
   * The newest message the conversation had then: what is newer may be this one. 0 when the app
   * didn't know the conversation; then the time says it.
   */
  after: number
  /** When it was written (ms, this phone's clock). */
  at: number
  /** When it last went out, by the server's clock (ms); null when that wasn't known. */
  wentAt?: number | null
}

/** Where a message goes: a conversation, or a person there is none with yet. */
export interface Recipient {
  /** `chatKeyOf`, `personChatKey`. */
  key: string
  conversationId: string | null
  userId: string | null
  name: string
}

type Box = Record<string, Pending[]>

const file = () => new File(Paths.document, 'outbox.json')
const listeners = new Set<() => void>()
const none: Pending[] = []
let box: Box | null = null
let counter = 0
/** Raised at sign-out: what is still running then belongs to someone who left. */
let session = 0

function load(): Box {
  if (box) return box
  box = {}
  try {
    const saved = file()
    if (saved.exists)
      for (const [key, list] of Object.entries(JSON.parse(saved.textSync()) as Box))
        // The app was closed while it went: it may have arrived.
        box[key] = list.map((p) =>
          p.state === 'sending' ? { ...p, state: 'failed', unsure: true, unread: true } : p,
        )
  } catch {
    // An unreadable file: nothing waits.
  }
  return box
}

function set(key: string, change: (list: Pending[]) => Pending[]) {
  const now = load()
  const list = change(now[key] ?? none)
  box = { ...now, [key]: list }
  if (list.length === 0) delete box[key]
  try {
    if (Object.keys(box).length > 0) file().write(JSON.stringify(box))
    else if (file().exists) file().delete()
  } catch {
    // Kept in memory for this run.
  }
  for (const listener of listeners) listener()
}

const patch = (key: string, id: string, change: Partial<Pending>) =>
  set(key, (list) => list.map((p) => (p.id === id ? { ...p, ...change } : p)))
const drop = (key: string, id: string) => set(key, (list) => list.filter((p) => p.id !== id))

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** What waits in a conversation, oldest first. */
export const useOutbox = (key: string | null): Pending[] =>
  useSyncExternalStore(subscribe, () => (key === null ? none : (load()[key] ?? none)))

/** Every conversation's (the list marks a row whose message didn't go). */
export const useOutboxes = (): Box => useSyncExternalStore(subscribe, load)

/** How many messages aren't on Campus Virtual yet, in every conversation. */
export const waitingMessages = () => Object.values(load()).reduce((n, list) => n + list.length, 0)

const failures = new Set<(to: Recipient) => void>()
/** A message didn't go (its conversation may be closed by then). */
export function onNotSent(listener: (to: Recipient) => void) {
  failures.add(listener)
  return () => {
    failures.delete(listener)
  }
}

/** Campus Virtual's clock may be a little behind our server's. */
const CLOCKS_APART = 2 * 60_000

/**
 * The message as Campus Virtual has it, or undefined: newer than what the conversation had, and not
 * from before this one went out (an earlier "da" isn't it, though the phone's copy didn't have it).
 * Without the server's time the order alone says it: the phone's clock may be wrong.
 */
export function arrived(pending: Pending, messages: Message[]) {
  const since = pending.wentAt ?? (pending.after > 0 ? null : pending.at)
  return messages.find(
    (m) =>
      m.own &&
      sameWords(m.text, pending.text) &&
      Number(m.id) > pending.after &&
      (since === null || m.sentAt === null
        ? pending.after > 0
        : Date.parse(m.sentAt) >= since - CLOCKS_APART),
  )
}

const newest = (messages: Message[]) => messages.reduce((n, m) => Math.max(n, Number(m.id)), 0)

/** When to look for a message that had no answer (ms, each after the look before it). */
const LOOK_AFTER = [1500, 4000, 8000]
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** The conversation a first message made, once known. */
const made = new Map<string, string>()

/** One at a time in each conversation, so they arrive in the order they were written. */
const queues = new Map<string, Promise<void>>()
function inTurn(key: string, work: () => Promise<void>) {
  const turn = (queues.get(key) ?? Promise.resolve()).then(work)
  queues.set(
    key,
    turn.catch(() => undefined),
  )
  return turn
}

async function look(to: Recipient, pending: Pending): Promise<boolean> {
  const id =
    to.conversationId ?? made.get(to.key) ?? (to.userId ? await conversationIdOf(to.userId) : null)
  if (id === null) return false
  made.set(to.key, id)
  const { messages } = await readLatest(id)
  return arrived(pending, messages) !== undefined
}

async function deliver(to: Recipient, id: string) {
  const mine = session
  const pending = load()[to.key]?.find((p) => p.id === id)
  if (!pending) return
  const fail = (change: Partial<Pending>) => {
    if (mine !== session) return
    patch(to.key, id, { state: 'failed', unread: false, ...change })
    haptic('reject')
    for (const listener of failures) listener(to)
  }
  if (!onlineManager.isOnline()) return fail({})
  try {
    if (pending.unsure) {
      if (await look(to, pending)) return drop(to.key, id)
      if (mine !== session) return
      patch(to.key, id, { unsure: false })
    }
  } catch {
    return fail({ unsure: true, unread: true })
  }
  const known = to.conversationId ?? made.get(to.key) ?? null
  const after = Math.max(pending.after, newest(knownMessages(known)))
  const wentAt = serverNow()
  const sent = { ...pending, after, wentAt }
  patch(to.key, id, { after, wentAt })
  try {
    if (known) await sendMessage(known, pending.text)
    else if (to.userId) {
      const { conversation } = await startConversation(to.userId, pending.text)
      if (mine === session) made.set(to.key, conversation.id)
    }
    if (mine === session) drop(to.key, id)
  } catch (error) {
    const fate = fateOf(error)
    if (fate === 'not') return fail({ refused: turnedDown(error), until: tooManyUntil(error) })
    if (fate === 'made') {
      // It is there: read for the conversation to show it, now or when it is opened again.
      for (const pause of [0, ...LOOK_AFTER]) {
        await wait(pause)
        if (mine !== session) return
        if (await look(to, sent).catch(() => false)) break
      }
      refreshLists()
      return drop(to.key, id)
    }
    const refused = turnedDown(error)
    for (const pause of refused ? [0] : LOOK_AFTER) {
      await wait(pause)
      if (mine !== session) return
      try {
        if (await look(to, sent)) return drop(to.key, id)
      } catch {
        return fail({ unsure: true, unread: true })
      }
    }
    // It may still arrive late: Try again looks first.
    fail({ unsure: !refused, refused })
  }
}

/** Sends a message: it shows at once, and goes after the ones before it. */
export function send(to: Recipient, text: string) {
  const id = `${Date.now().toString(36)}${(counter++).toString(36)}`
  const after = newest(knownMessages(to.conversationId ?? made.get(to.key) ?? null))
  set(to.key, (list) => [
    ...list,
    {
      id,
      text,
      state: 'sending',
      unsure: false,
      unread: false,
      refused: false,
      after,
      at: Date.now(),
    },
  ])
  void inTurn(to.key, () => deliver(to, id))
}

export function tryAgain(to: Recipient, id: string) {
  patch(to.key, id, { state: 'sending', refused: false, until: null })
  void inTurn(to.key, () => deliver(to, id))
}

/** The student gives it up (Delete draft). */
export const discard = (key: string, id: string) => drop(key, id)

/** What the conversation shows now: one that is there after all goes from the list. */
export function reconcile(key: string, messages: Message[]) {
  const there = (load()[key] ?? none).filter(
    // One that surely didn't go isn't there, whatever has the same words.
    (p) => p.state === 'failed' && p.unsure && arrived(p, messages),
  )
  if (there.length > 0) set(key, (list) => list.filter((p) => !there.includes(p)))
}

/** Sign-out: nothing of this student's is kept or sent any more. */
export function forgetOutbox() {
  session++
  box = {}
  made.clear()
  queues.clear()
  try {
    if (file().exists) file().delete()
  } catch {
    // nothing to remove
  }
  for (const listener of listeners) listener()
}
