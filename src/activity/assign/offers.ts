/**
 * The conversions offered to fix a hand-in (the web's `assign/offers.ts`, `mobile-d/04` §4.6):
 * never automatic, only where the result is what the assignment takes. `server` is an office file
 * to PDF through CampusPulse's converter; `shrink` (a photo over the size limit made smaller) is
 * the phone's own.
 */
import type { CvAssignment } from '@/campusVirtual/api'

import { extensionOf, type FileProblem } from '../checks'
import { isImage, type Conversion } from './convert'
import type { StagedFile } from './staging'

export interface Offer {
  kind: Conversion | 'server'
  ids: string[]
}

const OFFICE = new Set(['.doc', '.docx', '.odt', '.rtf', '.ppt', '.pptx', '.odp'])
const TEXT = new Set(
  '.txt .md .markdown .log .c .h .cpp .hpp .cc .cs .java .kt .py .js .ts .tsx .jsx .json .xml .html .htm .css .sql .sh .yml .yaml .vhd .vhdl .v .sv .m .r .go .rs .php .asm .s .tex'.split(
    ' ',
  ),
)

type Kind = 'image' | 'pdf' | 'text' | 'office' | 'other'

export function kindOfFile(name: string): Kind {
  const ext = extensionOf(name)
  if (isImage(name)) return 'image'
  if (ext === '.pdf') return 'pdf'
  if (OFFICE.has(ext)) return 'office'
  if (TEXT.has(ext)) return 'text'
  return 'other'
}

const takesPdf = (rules: CvAssignment) => rules.files?.types.includes('.pdf') ?? false
const takesAny = (rules: CvAssignment) => (rules.files?.types.length ?? 0) === 0

/** The offer on one row: a wrong type where PDF is wanted, or a photo over the size limit. */
export function rowOffer(
  item: StagedFile,
  rules: CvAssignment,
  problems: FileProblem[],
): Offer | null {
  const kind = kindOfFile(item.name)
  // A PDF made here from photos, still over the limit: made again from them, smaller.
  if (
    kind === 'pdf' &&
    problems.some((p) => p.kind === 'tooBig') &&
    item.from !== null &&
    item.from.every((f) => kindOfFile(f.name) === 'image')
  )
    return { kind: 'shrink', ids: [item.id] }
  if (
    kind === 'image' &&
    problems.some((p) => p.kind === 'tooBig') &&
    !problems.some((p) => p.kind === 'wrongType')
  )
    return { kind: 'shrink', ids: [item.id] }
  if (!problems.some((p) => p.kind === 'wrongType') || !takesPdf(rules)) return null
  switch (kind) {
    case 'text':
      return { kind: 'textToPdf', ids: [item.id] }
    case 'image':
      return { kind: 'imagesToPdf', ids: [item.id] }
    case 'office':
      return { kind: 'server', ids: [item.id] }
    default:
      return null
  }
}

/**
 * The offers that would fix the whole set, shown above the list: several photos into one PDF
 * (when photos aren't taken, or there are too many files), several PDFs into one (too many), or
 * everything into one .zip (too many, where a zip is taken).
 */
export function setOffers(files: StagedFile[], rules: CvAssignment, kept: number): Offer[] {
  const limits = rules.files
  if (!limits || files.length < 2) return []
  const tooMany = kept + files.length > limits.maxFiles
  const offers: Offer[] = []
  const images = files.filter((item) => kindOfFile(item.name) === 'image')
  const pdfs = files.filter((item) => kindOfFile(item.name) === 'pdf')
  const imagesWrong = images.some(
    (item) => limits.types.length > 0 && !limits.types.includes(extensionOf(item.name)),
  )
  if ((takesPdf(rules) || takesAny(rules)) && images.length >= 2 && (imagesWrong || tooMany))
    offers.push({ kind: 'imagesToPdf', ids: images.map((item) => item.id) })
  if ((takesPdf(rules) || takesAny(rules)) && pdfs.length >= 2 && tooMany)
    offers.push({ kind: 'pdfsToPdf', ids: pdfs.map((item) => item.id) })
  if (tooMany && (takesAny(rules) || limits.types.includes('.zip')))
    offers.push({ kind: 'zip', ids: files.map((item) => item.id) })
  return offers
}

/** Whether scanning comes first among the sources: the assignment takes PDF (or anything). */
export function scanFirst(rules: CvAssignment): boolean {
  return takesPdf(rules) || takesAny(rules)
}
