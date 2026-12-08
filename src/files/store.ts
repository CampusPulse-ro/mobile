/**
 * Campus Virtual files kept on the phone (`mobile-d/04` §4.5): a file read whole when opened is
 * kept in the app's cache directory (Android may clear it when space runs low), so it opens again
 * at once and offline. An index in SQLite says what is here without touching the disk.
 *
 * - Each file sits in a folder of its own under its real name (`files/<fileId>/<name>`), so Share
 *   and Open with hand other apps the name the teacher gave it.
 * - A copy is current while Campus Virtual's `modifiedAt` is the one it was read at.
 * - Kept files go after 30 days unopened, and oldest-opened first past 1 GB or a tenth of the free
 *   space; all of them at sign-out and sign-in. With **Keep files I open** off, an opened file is
 *   read into a scratch folder and deleted when its viewer closes.
 */
import { Directory, File, Paths } from 'expo-file-system'
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite'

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
})

/** Where kept files live, and where files read with keeping off wait for their viewer to close. */
const keptRoot = () => new Directory(Paths.cache, 'files')
const scratchRoot = () => new Directory(Paths.cache, 'files-open')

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

/** The kept copy of a file, if it is still on the phone (marked opened now). */
export function keptCopy(fileId: string): KeptFile | null {
  const row = index().getFirstSync<Row>('SELECT * FROM files WHERE file_id = ?', fileId)
  if (!row) return null
  if (!new File(row.uri).exists) {
    index().runSync('DELETE FROM files WHERE file_id = ?', fileId)
    return null
  }
  const now = Date.now()
  index().runSync('UPDATE files SET opened_at = ? WHERE file_id = ?', now, fileId)
  return { ...fromRow(row), openedAt: now }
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
  return new File(dir, `${ref.fileId}-${Date.now()}`)
}

/**
 * Moves a file read whole into place: the kept folder (indexed, then the folder trimmed to its
 * limits), or the scratch folder when keeping is off.
 */
export function place(ref: FileRef, temp: File, keep: boolean): File {
  const dir = new Directory(keep ? keptRoot() : scratchRoot(), ref.fileId)
  if (dir.exists) dir.delete()
  dir.create({ intermediates: true, idempotent: true })
  const target = new File(dir, safeName(ref.name))
  temp.moveSync(target)
  if (keep) record(ref, target)
  return target
}

function record(ref: FileRef, file: File) {
  const now = Date.now()
  index().runSync(
    `INSERT OR REPLACE INTO files (file_id, name, mime, size, modified_at, uri, kind, opened_at, stored_at)
     VALUES (?, ?, ?, ?, ?, ?, 'kept', ?, ?)`,
    ref.fileId,
    ref.name,
    ref.mimeType,
    file.size,
    ref.modifiedAt,
    file.uri,
    now,
    now,
  )
  prune()
}

/** Deletes a file read with keeping off (its viewer closed). */
export function dropScratch(fileId: string) {
  try {
    const dir = new Directory(scratchRoot(), fileId)
    if (dir.exists) dir.delete()
  } catch {
    // already gone
  }
}

function remove(rows: { file_id: string }[]) {
  for (const row of rows) {
    try {
      const dir = new Directory(keptRoot(), row.file_id)
      if (dir.exists) dir.delete()
    } catch {
      // gone already
    }
    index().runSync('DELETE FROM files WHERE file_id = ?', row.file_id)
  }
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

/** Removes every kept file (Keep files I open turned off, or from Profile). */
export function clearKept() {
  remove(index().getAllSync<{ file_id: string }>("SELECT file_id FROM files WHERE kind = 'kept'"))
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
  try {
    index().execSync('DELETE FROM files; DELETE FROM places;')
  } catch {
    // the index is rebuilt empty below either way
  }
  for (const dir of [keptRoot(), scratchRoot(), tempRoot()]) {
    try {
      if (dir.exists) dir.delete()
    } catch {
      // nothing to remove
    }
  }
}

/** At start: scratch copies left by a viewer the system closed, and kept files past their time. */
export function tidyFiles() {
  try {
    for (const dir of [scratchRoot(), tempRoot()]) if (dir.exists) dir.delete()
    prune()
  } catch {
    // next start
  }
}
