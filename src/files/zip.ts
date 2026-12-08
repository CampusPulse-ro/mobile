/**
 * A zip's listing and its entries (the web's `viewers/zip.ts`), from the phone's copy: the central
 * directory read for the listing (encrypted entries and the ones fflate can't inflate are marked),
 * one entry inflated when it is opened. A zip inside a zip is taken out and read the same way.
 */
import { inflateSync } from 'fflate'

import { decodeText } from './text'

export interface ZipEntry {
  path: string
  size: number
  compressedSize: number
  method: number
  encrypted: boolean
  directory: boolean
  offset: number
}

export class ZipError extends Error {
  readonly reason: 'notZip' | 'tooBig' | 'unsupported' | 'encrypted'
  constructor(reason: 'notZip' | 'tooBig' | 'unsupported' | 'encrypted') {
    super(`zip: ${reason}`)
    this.reason = reason
  }
}

/** Zips the phone reads whole to list (bigger: open it with another app). */
export const ZIP_LIMIT = 100 * 1024 * 1024

const u16 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8)
const u32 = (bytes: Uint8Array, at: number) => (u16(bytes, at) | (u16(bytes, at + 2) << 16)) >>> 0

/** The listing from the central directory (files and folders as the zip names them). */
export function listZip(bytes: Uint8Array): ZipEntry[] {
  const tailStart = Math.max(0, bytes.length - (22 + 0xffff))
  let end = -1
  for (let i = bytes.length - 22; i >= tailStart; i--)
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      end = i
      break
    }
  if (end < 0) throw new ZipError('notZip')
  const count = u16(bytes, end + 10)
  const directoryOffset = u32(bytes, end + 16)
  if (directoryOffset === 0xffffffff || count === 0xffff) throw new ZipError('unsupported')
  if (count > 10_000) throw new ZipError('tooBig')
  const entries: ZipEntry[] = []
  let at = directoryOffset
  for (let i = 0; i < count && at + 46 <= bytes.length; i++) {
    if (u32(bytes, at) !== 0x02014b50) break
    const nameLength = u16(bytes, at + 28)
    const extraLength = u16(bytes, at + 30)
    const commentLength = u16(bytes, at + 32)
    // Bit 11: the name is UTF-8; older zips (Windows) used the machine's code page.
    const flags = u16(bytes, at + 8)
    const raw = bytes.subarray(at + 46, at + 46 + nameLength)
    const path = decodeText(raw, flags & 0x800 ? 'utf-8' : null).text
    entries.push({
      path,
      size: u32(bytes, at + 24),
      compressedSize: u32(bytes, at + 20),
      method: u16(bytes, at + 10),
      encrypted: (flags & 1) === 1,
      directory: path.endsWith('/'),
      offset: u32(bytes, at + 42),
    })
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

/** The files to show: not folders, not the Mac's `__MACOSX` copies. */
export function shownEntries(entries: ZipEntry[]): ZipEntry[] {
  return entries.filter(
    (e) => !e.directory && !e.path.startsWith('__MACOSX/') && !/(^|\/)\.DS_Store$/.test(e.path),
  )
}

/** One entry's bytes: from its local header on, inflated when it was deflated. */
export function readEntry(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  if (entry.encrypted) throw new ZipError('encrypted')
  if (entry.method !== 0 && entry.method !== 8) throw new ZipError('unsupported')
  if (entry.size > ZIP_LIMIT) throw new ZipError('tooBig')
  if (u32(bytes, entry.offset) !== 0x04034b50) throw new ZipError('notZip')
  const start = entry.offset + 30 + u16(bytes, entry.offset + 26) + u16(bytes, entry.offset + 28)
  const data = bytes.subarray(start, start + entry.compressedSize)
  if (entry.method === 0) return data
  return inflateSync(data, { out: new Uint8Array(entry.size) })
}

/** The bytes of the file at `path` inside a zip's bytes. */
export function readPath(bytes: Uint8Array, path: string): Uint8Array {
  const entry = listZip(bytes).find((e) => e.path === path)
  if (!entry) throw new ZipError('notZip')
  return readEntry(bytes, entry)
}
