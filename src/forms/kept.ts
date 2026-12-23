/**
 * The page of a questionnaire or a feedback that was being sent, kept on the phone from the send
 * until it is known to have arrived: Campus Virtual has none of its answers until then, so a lost
 * send and a closed app would lose them. One file each (`answers/<key>.json` in the document
 * folder). Moving on from the page saves it there; sign-out removes them all.
 */
import { Directory, File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'

export interface Kept<P = unknown, D = unknown> {
  /** Its name, for the question before signing out. */
  name: string
  /** The page as it was shown: once it closed, its questions can't be read any more. */
  page: P
  /** The answers as they are now: they may have been changed since the send. */
  drafts: Record<number, D>
  /** What was sent (`sendOnce`). */
  what: string
  /** What Campus Virtual had right before the send. */
  before: unknown
  at: number
}

/** One nobody came back for. */
const TOO_OLD = 60 * 24 * 60 * 60 * 1000

const folder = () => new Directory(Paths.document, 'answers')
const fileOf = (key: string) => new File(folder(), `${key}.json`)
/** Read once; null: there is none. */
const known = new Map<string, Kept | null>()
const listeners = new Set<() => void>()

function set(key: string, kept: Kept | null) {
  known.set(key, kept)
  for (const listener of listeners) listener()
}

function load(key: string): Kept | null {
  try {
    const file = fileOf(key)
    if (!file.exists) return null
    const kept = JSON.parse(file.textSync()) as Kept
    if (Date.now() - kept.at < TOO_OLD) return kept
    file.delete()
  } catch {
    // Unreadable: nothing to start from.
  }
  return null
}

export function keptAnswers<P, D>(key: string): Kept<P, D> | null {
  if (!known.has(key)) known.set(key, load(key))
  return known.get(key) as Kept<P, D> | null
}

export const useKept = <P, D>(key: string): Kept<P, D> | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => keptAnswers<P, D>(key),
  )

export function keepAnswers(key: string, kept: Omit<Kept, 'at'>) {
  const now = { ...kept, at: Date.now() }
  set(key, now)
  try {
    folder().create({ intermediates: true, idempotent: true })
    fileOf(key).write(JSON.stringify(now))
  } catch {
    // No room: they are kept while the app is open.
  }
}

/** They are changed after the send. */
export function changeKept(key: string, drafts: Kept['drafts']) {
  const kept = keptAnswers(key)
  if (kept) keepAnswers(key, { ...kept, drafts })
}

/** They arrived, or are saved on Campus Virtual. */
export function dropAnswers(key: string) {
  if (keptAnswers(key) === null) return
  set(key, null)
  try {
    const file = fileOf(key)
    if (file.exists) file.delete()
  } catch {
    // Tried again at sign-out.
  }
}

/** The names of all that are kept: signing out loses them. */
export function keptNames(): string[] {
  try {
    if (folder().exists)
      for (const file of folder().list()) keptAnswers(file.name.replace(/\.json$/, ''))
  } catch {
    // Those read already.
  }
  return [...known.values()].flatMap((kept) => (kept ? [kept.name] : []))
}

export function forgetKept() {
  known.clear()
  try {
    if (folder().exists) folder().delete()
  } catch {
    // Nothing of it is read any more.
  }
}
