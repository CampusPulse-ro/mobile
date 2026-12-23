/**
 * Our own staging list for a hand-in (`mobile-d/04` §4.6, the web's `assign/staging.ts`): the
 * files the student collects from the phone's sources, the handed-in files they took out and the
 * online text being written, per assignment. Nothing here goes anywhere until they confirm.
 *
 * Every added file is copied at once into the app's own folder (`staging/<course>-<assignment>/`
 * in the document directory): a picker's `content://` grant can end, and the list must survive
 * closing the screen, the app being killed and a restart. The list itself is a `stage.json` beside
 * the files. A successful save takes out what went with it; sign-out removes every stage.
 */
import { Directory, File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'

import { safeName } from '@/files/store'

export interface StagedFile {
  id: string
  uri: string
  name: string
  size: number | null
  mimeType: string
  /** Made by a conversion from these files (Undo puts them back). */
  from: StagedFile[] | null
}

/** Why a conversion didn't work. */
export type ConvertFailure =
  | 'unreadable'
  | 'converter'
  | 'serverFailed'
  | 'passwordProtected'
  | 'tooBig'
  | 'limit'
  /** A PDF can't show some of the text's characters (`symbols`). */
  | 'symbols'

export interface Stage {
  files: StagedFile[]
  /** The online text being written, or null while it isn't being changed. */
  text: string | null
  /**
   * The text Campus Virtual had when that one was started: if it has another one now, someone
   * changed it since (the student, on another device). Null: not known.
   */
  textBase: string | null
  /** The student's own text, while they go on with the one on Campus Virtual instead. */
  textAside: string | null
  /** A new discussion's subject (a forum post staged the same way). */
  subject: string
  /** Handed-in files (their `fileId`) taken out: the next save leaves them out. */
  removed: string[]
  /** The rows a conversion is working on. */
  converting: string[]
  /** A conversion that didn't work: its rows and why. */
  failed: { ids: string[]; reason: ConvertFailure; symbols?: string[] } | null
  /** Brought back from the phone after the app restarted, and not changed since. */
  restored: boolean
}

/** A file picked on the phone, before it is copied into the stage. */
export interface Picked {
  uri: string
  name: string
  mimeType: string
}

const empty: Stage = {
  files: [],
  text: null,
  textBase: null,
  textAside: null,
  subject: '',
  removed: [],
  converting: [],
  failed: null,
  restored: false,
}

const stages = new Map<string, Stage>()
const listeners = new Set<() => void>()
let counter = 0

const root = () => new Directory(Paths.document, 'staging')
const folderOf = (key: string) => new Directory(root(), key)
const listOf = (key: string) => new File(folderOf(key), 'stage.json')

/** Which assignment a stage is for. */
export const stageKey = (courseId: number, assignmentId: number) => `${courseId}-${assignmentId}`

const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}`

function notify() {
  for (const listener of listeners) listener()
}

/** The stage, read from the phone the first time it's asked for after a start. */
function load(key: string): Stage {
  const known = stages.get(key)
  if (known) return known
  let stage = empty
  try {
    const list = listOf(key)
    if (list.exists) {
      const saved = JSON.parse(list.textSync()) as Partial<Stage>
      // Only rows whose files are still there.
      const files = (saved.files ?? []).filter((f) => new File(f.uri).exists)
      if (
        files.length > 0 ||
        (saved.text ?? null) !== null ||
        (saved.textAside ?? null) !== null ||
        saved.subject ||
        (saved.removed ?? []).length > 0
      )
        stage = {
          ...empty,
          files,
          text: saved.text ?? null,
          textBase: saved.textBase ?? null,
          textAside: saved.textAside ?? null,
          subject: saved.subject ?? '',
          removed: saved.removed ?? [],
          restored: true,
        }
    }
  } catch {
    // An unreadable list: start empty.
  }
  stages.set(key, stage)
  return stage
}

function save(key: string, stage: Stage) {
  try {
    const dir = folderOf(key)
    const { files, text, textBase, textAside, subject, removed } = stage
    const written = text !== null || textAside !== null || subject !== ''
    if (files.length === 0 && !written && removed.length === 0) {
      if (dir.exists) dir.delete()
      return
    }
    dir.create({ intermediates: true, idempotent: true })
    listOf(key).write(JSON.stringify({ files, text, textBase, textAside, subject, removed }))
  } catch {
    // Kept in memory for this run; the phone's copy is a convenience.
  }
}

function set(key: string, change: (stage: Stage) => Stage, { persist = true } = {}) {
  const next = change(load(key))
  stages.set(key, next)
  if (persist) save(key, next)
  notify()
}

export function useStage(key: string): Stage {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => load(key),
  )
}

/** Every stage on this phone, by its key. */
export function allStages(): [string, Stage][] {
  try {
    const keys = root().exists
      ? root()
          .list()
          .filter((entry) => entry instanceof Directory)
          .map((entry) => entry.name)
      : []
    return keys.map((key) => [key, load(key)])
  } catch {
    return [...stages]
  }
}

/** The stage's files by id, in that order; null when one isn't on the phone any more. */
export function stagedFiles(key: string, ids: string[]): StagedFile[] | null {
  const files = ids.map((id) => load(key).files.find((f) => f.id === id))
  const here = files.filter((f): f is StagedFile => f !== undefined && new File(f.uri).exists)
  return here.length === ids.length ? here : null
}

/** Every file of a row and the rows it was made from, for deleting. */
function allFiles(file: StagedFile): StagedFile[] {
  return [file, ...(file.from ?? []).flatMap(allFiles)]
}

function deleteFile(file: StagedFile) {
  try {
    const f = new File(file.uri)
    if (f.exists) f.delete()
  } catch {
    // gone already
  }
}

/**
 * Copies picked files into the stage. A file picked again under the same name replaces the
 * earlier one (as on the web). Returns the new rows.
 */
export function addFiles(key: string, picked: Picked[]): StagedFile[] {
  const dir = folderOf(key)
  dir.create({ intermediates: true, idempotent: true })
  const added: StagedFile[] = []
  for (const item of picked) {
    const id = newId()
    const target = new File(dir, `${id}-${safeName(item.name)}`)
    try {
      new File(item.uri).copySync(target)
    } catch {
      continue
    }
    added.push({
      id,
      uri: target.uri,
      name: item.name,
      size: target.exists ? target.size : null,
      mimeType: item.mimeType,
      from: null,
    })
  }
  set(key, (stage) => {
    const names = new Set(added.map((f) => f.name.toLowerCase()))
    const replaced = stage.files.filter((f) => names.has(f.name.toLowerCase()))
    replaced.flatMap(allFiles).forEach(deleteFile)
    return {
      ...stage,
      files: [...stage.files.filter((f) => !names.has(f.name.toLowerCase())), ...added],
      failed: null,
      restored: false,
    }
  })
  return added
}

export function removeFile(key: string, id: string) {
  set(key, (stage) => {
    const file = stage.files.find((f) => f.id === id)
    if (file) allFiles(file).forEach(deleteFile)
    return {
      ...stage,
      files: stage.files.filter((f) => f.id !== id),
      failed: null,
      restored: false,
    }
  })
}

/** Moves a row up (-1) or down (+1); its new position (from 1). */
export function moveFile(key: string, id: string, by: -1 | 1): number {
  let position = 0
  set(key, (stage) => {
    const files = [...stage.files]
    const at = files.findIndex((f) => f.id === id)
    const to = at + by
    if (at < 0 || to < 0 || to >= files.length) {
      position = at + 1
      return stage
    }
    ;[files[at], files[to]] = [files[to], files[at]]
    position = to + 1
    return { ...stage, files, restored: false }
  })
  return position
}

/** `current`: the text on Campus Virtual now, which the first change starts from. */
export function setText(key: string, text: string | null, current: string | null = null) {
  set(key, (stage) => ({
    ...stage,
    text,
    textBase: text === null ? null : stage.text === null ? current : stage.textBase,
    restored: false,
  }))
}

/** The student saw that Campus Virtual has another text now: theirs is to replace that one… */
export function keepText(key: string, current: string) {
  set(key, (stage) => ({ ...stage, textBase: current }))
}

/** …or they go on with that one, and can have theirs back. */
export function putTextAside(key: string) {
  set(key, (stage) => ({ ...stage, text: null, textBase: null, textAside: stage.text }))
}

/** Theirs again, over the one on Campus Virtual now; what they changed since is put aside. */
export function takeTextBack(key: string, current: string) {
  set(key, (stage) => ({
    ...stage,
    text: stage.textAside,
    textBase: current,
    textAside: stage.text,
  }))
}

/** Starts a text from `text`, unless one is being written already. */
export function seedText(key: string, text: string) {
  if (load(key).text === null) setText(key, text)
}

export function setSubject(key: string, subject: string) {
  set(key, (stage) => ({ ...stage, subject, restored: false }))
}

export function setRemoved(key: string, removed: string[]) {
  set(key, (stage) => ({ ...stage, removed, restored: false }))
}

export function setConverting(key: string, ids: string[]) {
  set(key, (stage) => ({ ...stage, converting: ids, failed: null }), { persist: false })
}

export function setFailed(key: string, failed: Stage['failed']) {
  set(key, (stage) => ({ ...stage, converting: [], failed }), { persist: false })
}

/** A conversion's result in place of its rows (at the first one's position), Undo-able. */
export function replaceWithResult(
  key: string,
  ids: string[],
  result: { uri: string; name: string; mimeType: string },
): StagedFile | null {
  let made: StagedFile | null = null
  set(key, (stage) => {
    const from = stage.files.filter((f) => ids.includes(f.id))
    const at = stage.files.findIndex((f) => ids.includes(f.id))
    if (from.length === 0 || at < 0) return { ...stage, converting: [] }
    const id = newId()
    const target = new File(folderOf(key), `${id}-${safeName(result.name)}`)
    const source = new File(result.uri)
    source.moveSync(target)
    made = {
      id,
      uri: target.uri,
      name: result.name,
      size: target.size,
      mimeType: result.mimeType,
      from,
    }
    const files = stage.files.filter((f) => !ids.includes(f.id))
    files.splice(at, 0, made)
    return { ...stage, files, converting: [], failed: null, restored: false }
  })
  return made
}

/** Undo a conversion: its rows back where it was, its file deleted. */
export function undoConversion(key: string, id: string) {
  set(key, (stage) => {
    const at = stage.files.findIndex((f) => f.id === id)
    const made = stage.files[at]
    if (!made?.from) return stage
    deleteFile(made)
    const files = [...stage.files]
    files.splice(at, 1, ...made.from)
    return { ...stage, files, restored: false }
  })
}

/** What a hand-in takes from the stage: its files (by id), its text and the files it took out. */
export interface Taken {
  files: string[]
  text: string | null
  removed: string[]
}

/** The stage as it goes out now, with these of its files. */
export function takenNow(key: string, files: StagedFile[]): Taken {
  const { text, removed } = load(key)
  return { files: files.map((f) => f.id), text, removed }
}

/**
 * After a hand-in arrived: what went with it leaves the stage. What was added or changed since (the
 * form is open again while nobody knows whether it arrived) stays: nothing else has it. `current`:
 * the text on Campus Virtual now, which the one that stays goes on from. Says whether something did.
 */
export function takeOut(key: string, taken: Taken, current: string): boolean {
  const stage = load(key)
  const went = stage.files.filter((f) => taken.files.includes(f.id))
  const files = stage.files.filter((f) => !went.includes(f))
  const text = stage.text === taken.text ? null : stage.text
  const removed = stage.removed.filter((id) => !taken.removed.includes(id))
  // A text put aside stays until a text is handed in: that was the choice.
  const textAside = taken.text === null ? stage.textAside : null
  if (files.length === 0 && text === null && textAside === null && removed.length === 0) {
    clearStage(key)
    return false
  }
  // A file made since from ones that went (a PDF of a photo) keeps them for its Undo.
  const kept = new Set(files.flatMap(allFiles).map((f) => f.uri))
  went
    .flatMap(allFiles)
    .filter((f) => !kept.has(f.uri))
    .forEach(deleteFile)
  const textBase = text === null ? null : current
  set(key, (now) => ({
    ...now,
    files,
    text,
    textBase,
    textAside,
    removed,
    failed: null,
    restored: false,
  }))
  return files.length > 0 || text !== null || removed.length > 0
}

/** After a successful save: the stage is empty again (its files deleted). */
export function clearStage(key: string) {
  stages.set(key, empty)
  try {
    const dir = folderOf(key)
    if (dir.exists) dir.delete()
  } catch {
    // next start
  }
  notify()
}

/** Sign-out: every stage, for every assignment. */
export function clearAllStages() {
  stages.clear()
  try {
    const dir = root()
    if (dir.exists) dir.delete()
  } catch {
    // nothing to remove
  }
  notify()
}

/** A file the stage made itself (a conversion's result) waits here until it joins the list. */
export function scratchFile(key: string, name: string): File {
  const dir = new Directory(folderOf(key), 'tmp')
  dir.create({ intermediates: true, idempotent: true })
  return new File(dir, `${newId()}-${safeName(name)}`)
}
