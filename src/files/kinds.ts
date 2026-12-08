import { extensionOf } from '@/activity/checks'

/** Which viewer shows a file (the web's `files/kinds.ts`; `courses-ux/04` §4.1). */
export type ViewerKind =
  | 'pdf'
  | 'image'
  | 'video'
  | 'audio'
  | 'text'
  | 'markdown'
  | 'csv'
  /** Word, PowerPoint, Excel, OpenDocument and RTF: a PDF made by CampusPulse's converter. */
  | 'office'
  | 'archive'
  | 'other'

const BY_EXTENSION: Record<string, ViewerKind> = {
  pdf: 'pdf',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  svg: 'image',
  heic: 'image',
  heif: 'image',
  avif: 'image',
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  m4v: 'video',
  '3gp': 'video',
  mkv: 'video',
  mp3: 'audio',
  ogg: 'audio',
  oga: 'audio',
  m4a: 'audio',
  aac: 'audio',
  wav: 'audio',
  flac: 'audio',
  opus: 'audio',
  md: 'markdown',
  markdown: 'markdown',
  csv: 'csv',
  tsv: 'csv',
  doc: 'office',
  docx: 'office',
  odt: 'office',
  rtf: 'office',
  ppt: 'office',
  pptx: 'office',
  odp: 'office',
  xls: 'office',
  xlsx: 'office',
  ods: 'office',
  zip: 'archive',
}

/** What an office file is, for the converter's waiting line ("Preparing the slides"). */
export function officeShape(name: string): 'slides' | 'doc' {
  const ext = extensionOf(name).slice(1)
  return ext === 'ppt' || ext === 'pptx' || ext === 'odp' ? 'slides' : 'doc'
}

/** The program a converted file came from ("converted from PowerPoint"). */
export function officeSource(name: string): string {
  switch (extensionOf(name).slice(1)) {
    case 'doc':
    case 'docx':
      return 'Word'
    case 'ppt':
    case 'pptx':
      return 'PowerPoint'
    case 'xls':
    case 'xlsx':
      return 'Excel'
    case 'rtf':
      return 'RTF'
    default:
      return 'OpenDocument'
  }
}

/**
 * Text and code by extension (the web's list; an HTML file shows its source on the phone, an SVG
 * is drawn as an image).
 */
const TEXT = new Set(
  'txt log c h cc cpp hpp cxx cs java kt kts py rb go rs js mjs cjs jsx ts tsx json xml html htm css scss sass less sql sh bash zsh ps1 bat cmd yml yaml toml ini cfg conf tex m r swift php vhd vhdl v sv svh asm s ned gradle properties makefile mk cmake dockerfile gitignore env pl lua dart scala hs erl ex exs clj fs vb ipynb'.split(
    ' ',
  ),
)

/** By the extension first (Moodle's MIME types are unreliable: `document/unknown`), then the type. */
export function viewerOf(name: string, mime?: string | null): ViewerKind {
  const ext = extensionOf(name).slice(1)
  const base = name.split('/').pop()?.toLowerCase() ?? ''
  if (BY_EXTENSION[ext]) return BY_EXTENSION[ext]
  if (TEXT.has(ext) || base === 'makefile' || base === 'dockerfile' || base === 'readme')
    return 'text'
  if (mime?.startsWith('image/')) return 'image'
  if (mime?.startsWith('video/')) return 'video'
  if (mime?.startsWith('audio/')) return 'audio'
  if (mime === 'application/pdf') return 'pdf'
  if (mime?.startsWith('text/')) return 'text'
  return 'other'
}

/** Viewers that play a file as it streams (through a link), rather than read all of it first. */
export const STREAMED: ReadonlySet<ViewerKind> = new Set(['video', 'audio'])

/** The types other apps need for Share and Open with when Moodle's is vague. */
const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  txt: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
  html: 'text/html',
  htm: 'text/html',
  json: 'application/json',
  xml: 'text/xml',
}

/** The file's MIME type for other apps: Moodle's when it is specific, else by its extension. */
export function mimeOf(name: string, mime?: string | null): string {
  const vague = !mime || mime === 'document/unknown' || mime === 'application/octet-stream'
  if (!vague) return mime
  const ext = extensionOf(name).slice(1)
  if (MIME_BY_EXTENSION[ext]) return MIME_BY_EXTENSION[ext]
  return TEXT.has(ext) ? 'text/plain' : 'application/octet-stream'
}
