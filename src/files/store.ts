/**
 * Campus Virtual files on the phone (`mobile-d/04` §4.5), of two kinds:
 *
 * - **Kept**: a file read whole when opened, in the app's cache directory (Android may clear it
 *   when space runs low), so it opens again at once and offline. Kept files go after 30 days
 *   unopened, and oldest-opened first past 1 GB or a tenth of the free space. With **Keep files I
 *   open** off, an opened file is read into a scratch folder and deleted when its viewer closes.
 * - **Saved** for offline by the student (a file, or a course's files), in the app's document
 *   directory, which Android never clears; they stay until the student removes them.
 *
 * Each file sits in a folder of its own under its real name (`files/<fileId>/<name>`), so Share
 * and Open with hand other apps the name the teacher gave it. A copy is current while Campus
 * Virtual's `modifiedAt` is the one it was read at. An index in SQLite says what is here without
 * touching the disk. Everything goes at sign-out and sign-in.
 */
import { Directory, File, Paths } from 'expo-file-system'
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite'
import { useSyncExternalStore } from 'react'

import { isInside, isKeptId } from './ids'

/** What the viewer needs to know about a file before reading it. */
export interface FileRef {
  fileId: string
  name: string
  mimeType: string | null
  size: number | null
  modifiedAt: string | null
}

export interface KeptFile extends FileRef {
  uri: string
  size: number
  openedAt: number
  /** Saved for offline by the student (else kept automatically). */
  saved: boolean
  courseId: number | null
}

/**
 * An office file's PDF made by CampusPulse's converter is kept beside it as a file of its own
 * (`<fileId>:pdf`), and saved and removed with it.
 */
export const previewIdOf = (fileId: string) => `${fileId}:pdf`
const isPreview = (fileId: string) => fileId.endsWith(':pdf')

/** Where a file read whole goes: kept, saved for offline, or a scratch copy for one viewing. */
export type Where = 'kept' | 'saved' | 'scratch'

// --- changes, for the screens that show what is on the phone ---

let version = 0
let account = 0

/** Moves at every sign-out: a file read for the student before it isn't put in place after it. */
export const filesAccount = () => account
const listeners = new Set<() => void>()

function changed() {
  version += 1
  listeners.forEach((listener) => listener())
}

/** A number that moves whenever files are kept, saved or removed: re-read what the screen shows. */
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useFilesVersion(): number {
  return useSyncExternalStore(subscribe, () => version)
}

const DAY = 24 * 60 * 60 * 1000
const MAX_AGE = 30 * DAY
const MAX_BYTES = 1024 * 1024 * 1024

let db: SQLiteDatabase | null = null

function index(): SQLiteDatabase {
  if (!db) {
    db = openDatabaseSync('files.db')
    db.execSync(`
      CREATE TABLE IF NOT EXISTS files (
        file_id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        mime TEXT,
        size INTEGER NOT NULL,
        modified_at TEXT,
        uri TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'kept',
        course_id INTEGER,
        opened_at INTEGER NOT NULL,
        stored_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS places (
        file_id TEXT PRIMARY KEY NOT NULL,
        place REAL NOT NULL,
        at INTEGER NOT NULL
      );
    `)
  }
  return db
}

type Row = {
  file_id: string
  name: string
  mime: string | null
  size: number
  modified_at: string | null
  uri: string
  kind: string
  course_id: number | null
  opened_at: number
}

const fromRow = (row: Row): KeptFile => ({
  fileId: row.file_id,
  name: row.name,
  mimeType: row.mime,
  size: row.size,
  modifiedAt: row.modified_at,
  uri: row.uri,
  openedAt: row.opened_at,
  saved: row.kind === 'saved',
  courseId: row.course_id,
})

/**
 * Where kept and saved files live, and where files read with keeping off wait for their viewer to
 * close.
 */
const keptRoot = () => new Directory(Paths.cache, 'files')
const savedRoot = () => new Directory(Paths.document, 'files')
const scratchRoot = () => new Directory(Paths.cache, 'files-open')
const rootOf = (where: Where) =>
  where === 'saved' ? savedRoot() : where === 'kept' ? keptRoot() : scratchRoot()

/** A file's own folder. An id that isn't one never becomes a path. */
function folderOf(root: Directory, fileId: string): Directory {
  if (!isKeptId(fileId)) throw new Error('not a file id')
  return new Directory(root, fileId)
}

/**
 * A file the viewers may read without its id: one staged for a hand-in, or a zip on the phone that
 * a file inside it is taken from. The address of the file screen says which.
 */
export const isOurFile = (uri: string): boolean =>
  isInside(uri, [
    keptRoot().uri,
    savedRoot().uri,
    scratchRoot().uri,
    new Directory(Paths.document, 'staging').uri,
  ])

/** Deletes a file's folder wherever it is (kept, saved, scratch). */
function deleteFolders(fileId: string) {
  for (const root of [keptRoot(), savedRoot(), scratchRoot()]) {
    try {
      const dir = folderOf(root, fileId)
      if (dir.exists) dir.delete()
    } catch {
      // gone already
    }
  }
}

/** A file name Android accepts that still reads as the teacher's (no slashes, not too long). */
export function safeName(name: string): string {
  const clean =
    name
      .replace(/[/\\\0:*?"<>|]+/g, '_')
      .replace(/^\.+/, '')
      .trim() || 'file'
  if (clean.length <= 120) return clean
  const dot = clean.lastIndexOf('.')
  const ext = dot > 0 && clean.length - dot <= 10 ? clean.slice(dot) : ''
  return clean.slice(0, 120 - ext.length) + ext
}

/** **Keep files I open** (Profile): on unless the student turned it off. */
export function keepFilesOn(): boolean {
  const row = index().getFirstSync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    'keepOpened',
  )
  return row?.value !== '0'
}

export function setKeepFiles(on: boolean) {
  index().runSync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    'keepOpened',
    on ? '1' : '0',
  )
  if (!on) clearKept()
}

/** **Update saved files on mobile data** (Storage): off unless the student turned it on. */
export function mobileDataUpdatesOn(): boolean {
  const row = index().getFirstSync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    'mobileDataUpdates',
  )
  return row?.value === '1'
}

export function setMobileDataUpdates(on: boolean) {
  index().runSync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    'mobileDataUpdates',
    on ? '1' : '0',
  )
  changed()
}

/**
 * The phone's copy of a file, kept or saved, if it is still there; `open` marks it opened now
 * (what keeps a kept file from its 30 days).
 */
export function keptCopy(
  fileId: string,
  { open = true }: { open?: boolean } = {},
): KeptFile | null {
  const row = index().getFirstSync<Row>('SELECT * FROM files WHERE file_id = ?', fileId)
  if (!row) return null
  if (!new File(row.uri).exists) {
    index().runSync('DELETE FROM files WHERE file_id = ?', fileId)
    changed()
    return null
  }
  if (!open) return fromRow(row)
  const now = Date.now()
  index().runSync('UPDATE files SET opened_at = ? WHERE file_id = ?', now, fileId)
  return { ...fromRow(row), openedAt: now }
}

let savedCache: { version: number; ids: Set<string> } = { version: -1, ids: new Set() }

/** The saved files' ids, re-read when files change: course rows say "Saved". */
export function useSavedIds(): Set<string> {
  return useSyncExternalStore(subscribe, () => {
    if (savedCache.version !== version) savedCache = { version, ids: savedIds() }
    return savedCache.ids
  })
}

/** Whether a file is saved for offline now (the viewer's toggle). */
export function useIsSaved(fileId: string): boolean {
  return useSavedIds().has(fileId)
}

/** The ids of the files saved for offline (for the rows that say "Saved"). */
export function savedIds(): Set<string> {
  return new Set(
    index()
      .getAllSync<{ file_id: string }>("SELECT file_id FROM files WHERE kind = 'saved'")
      .map((row) => row.file_id),
  )
}

/** Whether a kept copy is the version Campus Virtual has now (an unknown date counts as yes). */
export function isCurrent(copy: KeptFile, ref: FileRef): boolean {
  return !ref.modifiedAt || !copy.modifiedAt || copy.modifiedAt === ref.modifiedAt
}

const tempRoot = () => new Directory(Paths.cache, 'files-tmp')

/** Where a download goes first: a failed one leaves the kept copy as it was. */
export function tempFor(ref: FileRef): File {
  const dir = tempRoot()
  dir.create({ intermediates: true, idempotent: true })
  return new File(dir, `${safeName(ref.fileId)}-${Date.now()}`)
}

/**
 * Moves a file read whole into place, replacing any copy it had: the kept folder (indexed, then
 * the folder trimmed to its limits), the saved one (indexed with its course), or the scratch
 * folder for one viewing.
 */
export function place(
  ref: FileRef,
  temp: File,
  where: Where,
  courseId: number | null = null,
): File {
  const dir = folderOf(rootOf(where), ref.fileId)
  deleteFolders(ref.fileId)
  dir.create({ intermediates: true, idempotent: true })
  const target = new File(dir, safeName(ref.name))
  temp.moveSync(target)
  if (where === 'scratch') {
    index().runSync('DELETE FROM files WHERE file_id = ?', ref.fileId)
    changed()
  } else record(ref, target, where, courseId)
  return target
}

function record(ref: FileRef, file: File, kind: 'kept' | 'saved', courseId: number | null) {
  const now = Date.now()
  index().runSync(
    `INSERT OR REPLACE INTO files (file_id, name, mime, size, modified_at, uri, kind, course_id, opened_at, stored_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ref.fileId,
    ref.name,
    ref.mimeType,
    file.size,
    ref.modifiedAt,
    file.uri,
    kind,
    courseId,
    now,
    now,
  )
  if (kind === 'kept') prune()
  // A saved office file takes its kept PDF with it.
  if (kind === 'saved' && !isPreview(ref.fileId)) {
    const pdf = keptCopy(previewIdOf(ref.fileId), { open: false })
    if (pdf && !pdf.saved) move(pdf, 'saved', courseId)
  }
  changed()
}

/** Moves a copy already on the phone between the kept and saved folders. */
function move(copy: KeptFile, to: 'kept' | 'saved', courseId: number | null) {
  const from = new File(copy.uri)
  // Its folder, taken before the move (a moved File points at its new place).
  const old = from.parentDirectory
  const dir = folderOf(rootOf(to), copy.fileId)
  dir.create({ intermediates: true, idempotent: true })
  const target = new File(dir, safeName(copy.name))
  if (from.uri !== target.uri) {
    from.moveSync(target)
    if (old.exists && old.uri !== dir.uri) old.delete()
  }
  index().runSync(
    'UPDATE files SET kind = ?, course_id = ?, uri = ? WHERE file_id = ?',
    to,
    courseId,
    target.uri,
    copy.fileId,
  )
  if (to === 'kept') prune()
  if (!isPreview(copy.fileId)) {
    const pdf = keptCopy(previewIdOf(copy.fileId), { open: false })
    if (pdf && pdf.saved !== (to === 'saved')) move(pdf, to, courseId)
  }
  changed()
}

/**
 * Saves a copy that is already on the phone and current for offline (a kept file the student
 * saves): true when it did, false when the file must be read first.
 */
export function saveCopy(ref: FileRef, courseId: number | null): boolean {
  const copy = keptCopy(ref.fileId, { open: false })
  if (!copy || !isCurrent(copy, ref)) return false
  if (!copy.saved || copy.courseId !== courseId) move(copy, 'saved', courseId ?? copy.courseId)
  return true
}

/**
 * No longer saved for offline: back among the kept files (the student opened it), or removed when
 * Keep files I open is off.
 */
export function unsave(fileId: string) {
  const copy = keptCopy(fileId, { open: false })
  if (!copy?.saved) return
  if (keepFilesOn()) move(copy, 'kept', null)
  else remove([{ file_id: fileId }])
}

/** A scratch file for one viewing that isn't a Campus Virtual file (a zip's entry), by a key. */
export function scratchFileFor(key: string, name: string): File {
  let hash = 5381
  for (let i = 0; i < key.length; i++) hash = ((hash * 33) ^ key.charCodeAt(i)) >>> 0
  const dir = new Directory(scratchRoot(), `entry-${hash.toString(36)}`)
  if (dir.exists) dir.delete()
  dir.create({ intermediates: true, idempotent: true })
  return new File(dir, safeName(name))
}

/** Deletes a scratch file made by `scratchFileFor` (its viewer closed). */
export function dropScratchFile(file: File) {
  try {
    const dir = file.parentDirectory
    if (dir.exists) dir.delete()
  } catch {
    // already gone
  }
}

/** Deletes a file read with keeping off (its viewer closed). */
export function dropScratch(fileId: string) {
  try {
    const dir = folderOf(scratchRoot(), fileId)
    if (dir.exists) dir.delete()
  } catch {
    // already gone
  }
}

function remove(rows: { file_id: string }[]) {
  for (const row of rows) {
    // An office file's PDF goes with it.
    const ids = isPreview(row.file_id) ? [row.file_id] : [row.file_id, previewIdOf(row.file_id)]
    for (const id of ids) {
      deleteFolders(id)
      index().runSync('DELETE FROM files WHERE file_id = ?', id)
    }
  }
  if (rows.length) changed()
}

/** Kept files past 30 days unopened, then the oldest-opened until under the cap. */
export function prune(now = Date.now()) {
  remove(
    index().getAllSync<{ file_id: string }>(
      "SELECT file_id FROM files WHERE kind = 'kept' AND opened_at < ?",
      now - MAX_AGE,
    ),
  )
  let cap = MAX_BYTES
  try {
    cap = Math.min(MAX_BYTES, Math.floor(Paths.availableDiskSpace / 10))
  } catch {
    // unknown free space: the 1 GB cap alone
  }
  const rows = index().getAllSync<{ file_id: string; size: number }>(
    "SELECT file_id, size FROM files WHERE kind = 'kept' ORDER BY opened_at DESC",
  )
  let total = 0
  const over: { file_id: string }[] = []
  // The newest always stays, even alone over the cap: it is the file being looked at.
  rows.forEach((row, i) => {
    total += row.size
    if (i > 0 && total > cap) over.push(row)
  })
  remove(over)
}

/** What kept files use: for Profile. */
export function keptUsage(): { count: number; bytes: number } {
  const row = index().getFirstSync<{ count: number; bytes: number | null }>(
    "SELECT COUNT(*) AS count, SUM(size) AS bytes FROM files WHERE kind = 'kept'",
  )
  return { count: row?.count ?? 0, bytes: row?.bytes ?? 0 }
}

/** What saved files use, per course (`courseId` null: saved from outside a course). */
export function savedUsage(): { courseId: number | null; count: number; bytes: number }[] {
  return index()
    .getAllSync<{ course_id: number | null; count: number; bytes: number | null }>(
      `SELECT course_id, COUNT(*) AS count, SUM(size) AS bytes FROM files
       WHERE kind = 'saved' GROUP BY course_id ORDER BY bytes DESC`,
    )
    .map((row) => ({ courseId: row.course_id, count: row.count, bytes: row.bytes ?? 0 }))
}

/**
 * What one course's saved files use. `_version` (from `useFilesVersion`) is only there so a
 * screen's memoised call is made again when files change.
 */
export function savedOf(courseId: number, _version: number): { count: number; bytes: number } {
  const row = index().getFirstSync<{ count: number; bytes: number | null }>(
    "SELECT COUNT(*) AS count, SUM(size) AS bytes FROM files WHERE kind = 'saved' AND course_id = ?",
    courseId,
  )
  return { count: row?.count ?? 0, bytes: row?.bytes ?? 0 }
}

/** Removes every kept file (Keep files I open turned off, or from Profile). */
export function clearKept() {
  remove(index().getAllSync<{ file_id: string }>("SELECT file_id FROM files WHERE kind = 'kept'"))
}

/** Removes a course's saved files (`null`: the ones saved from outside a course). */
export function removeSavedOf(courseId: number | null) {
  remove(
    courseId === null
      ? index().getAllSync<{ file_id: string }>(
          "SELECT file_id FROM files WHERE kind = 'saved' AND course_id IS NULL",
        )
      : index().getAllSync<{ file_id: string }>(
          "SELECT file_id FROM files WHERE kind = 'saved' AND course_id = ?",
          courseId,
        ),
  )
}

/** Removes every saved file (Storage → Remove all saved files). */
export function removeAllSaved() {
  remove(index().getAllSync<{ file_id: string }>("SELECT file_id FROM files WHERE kind = 'saved'"))
}

/**
 * Where the student was in a file (a PDF's page, a recording's second), for "Back to page 14":
 * the newest 500 files.
 */
export function placeIn(fileId: string): number | null {
  const row = index().getFirstSync<{ place: number }>(
    'SELECT place FROM places WHERE file_id = ?',
    fileId,
  )
  return row?.place ?? null
}

export function rememberPlace(fileId: string, place: number | null) {
  if (place === null || place <= 0) {
    index().runSync('DELETE FROM places WHERE file_id = ?', fileId)
    return
  }
  index().runSync(
    'INSERT OR REPLACE INTO places (file_id, place, at) VALUES (?, ?, ?)',
    fileId,
    place,
    Date.now(),
  )
  index().runSync(
    'DELETE FROM places WHERE file_id NOT IN (SELECT file_id FROM places ORDER BY at DESC LIMIT 500)',
  )
}

/** Removes every file of the account on this phone: at sign-out, and before a new sign-in. */
export function clearAllFiles() {
  account += 1
  try {
    index().execSync('DELETE FROM files; DELETE FROM places;')
  } catch {
    // the index is rebuilt empty below either way
  }
  for (const dir of [keptRoot(), savedRoot(), scratchRoot(), tempRoot()]) {
    try {
      if (dir.exists) dir.delete()
    } catch {
      // nothing to remove
    }
  }
  changed()
}

/** At start: scratch copies left by a viewer the system closed, and kept files past their time. */
export function tidyFiles() {
  try {
    for (const dir of [scratchRoot(), tempRoot()]) if (dir.exists) dir.delete()
    // Folders without a file (an interrupted move) go too.
    for (const root of [keptRoot(), savedRoot()])
      if (root.exists)
        for (const entry of root.list())
          if (entry instanceof Directory && entry.list().length === 0) entry.delete()
    prune()
  } catch {
    // next start
  }
}
