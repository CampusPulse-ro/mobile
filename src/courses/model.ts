/**
 * A course page's arithmetic (the web's `courses/model.ts` and `format.ts`): parts and their
 * order, the blocks of each part, what a file is by its name, a link's place in words.
 */
import { useTranslation } from 'react-i18next'

import { extensionOf } from '@/activity/checks'
import type { IconName } from '@/components/Icon'

import type { Contents, CourseCode, GradeValue, Item, Part, Section } from './api'

/** The parts in the order a course page shows them (the API's order). */
export const PART_ORDER: Part[] = ['info', 'course', 'lab', 'seminar', 'project', 'exam', 'other']

/** The parts a student can say a section is (Course information is section 0's alone). */
export const RETAG_PARTS: Part[] = ['course', 'lab', 'seminar', 'project', 'exam', 'other']

/** What a file is, for its icon and its word on a row ("PDF, 2.2 MB"). */
export type FileType =
  | 'pdf'
  | 'slides'
  | 'sheet'
  | 'doc'
  | 'image'
  | 'video'
  | 'audio'
  | 'code'
  | 'text'
  | 'archive'
  | 'web'
  | 'file'

const BY_EXTENSION: Record<string, FileType> = {
  pdf: 'pdf',
  ppt: 'slides',
  pptx: 'slides',
  odp: 'slides',
  key: 'slides',
  xls: 'sheet',
  xlsx: 'sheet',
  ods: 'sheet',
  csv: 'sheet',
  doc: 'doc',
  docx: 'doc',
  odt: 'doc',
  rtf: 'doc',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  heic: 'image',
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  mkv: 'video',
  mp3: 'audio',
  ogg: 'audio',
  wav: 'audio',
  m4a: 'audio',
  flac: 'audio',
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  html: 'web',
  htm: 'web',
  txt: 'text',
  md: 'text',
  log: 'text',
}
const CODE = new Set(
  'c h cc cpp hpp cs java kt py rb go rs js jsx ts tsx json xml css scss sql sh bash ps1 bat yml yaml toml ini tex m r swift php vhd vhdl v sv asm s ipynb'.split(
    ' ',
  ),
)

/** A file's type by its extension (Moodle's MIME types are unreliable), then by its MIME type. */
export function fileTypeOf(name: string, mime?: string | null): FileType {
  const ext = extensionOf(name).slice(1)
  if (BY_EXTENSION[ext]) return BY_EXTENSION[ext]
  if (CODE.has(ext)) return 'code'
  if (mime?.startsWith('image/')) return 'image'
  if (mime?.startsWith('video/')) return 'video'
  if (mime?.startsWith('audio/')) return 'audio'
  if (mime?.startsWith('text/')) return 'text'
  return 'file'
}

export const FILE_TYPE_ICON: Record<FileType, IconName> = {
  pdf: 'pictureAsPdf',
  slides: 'slideshow',
  sheet: 'tableChart',
  doc: 'description',
  image: 'image',
  video: 'videoFile',
  audio: 'audioFile',
  code: 'code',
  text: 'description',
  archive: 'folderZip',
  web: 'article',
  file: 'draft',
}

/** The icon of an activity kind on a course page. */
export function kindIcon(modName: string): IconName {
  switch (modName) {
    case 'assign':
      return 'assignment'
    case 'quiz':
      return 'quiz'
    case 'forum':
      return 'forum'
    case 'resource':
      return 'description'
    case 'folder':
      return 'folder'
    case 'page':
    case 'book':
      return 'article'
    case 'url':
      return 'link'
    case 'choice':
    case 'choicegroup':
      return 'ballot'
    case 'feedback':
    case 'questionnaire':
      return 'rateReview'
    case 'attendance':
      return 'howToReg'
    case 'label':
      return 'label'
    default:
      return 'extension'
  }
}

/** Every section, each subsection after its parent (a search result names either). */
export function allSections(sections: Section[]): Section[] {
  return sections.flatMap((section) => [
    section,
    ...allSections(section.items.flatMap((item) => (item.subsection ? [item.subsection] : []))),
  ])
}

/** Every item that is not a subsection, nested ones included. */
export function leavesOf(items: Item[]): Item[] {
  return items.flatMap((item) => (item.subsection ? leavesOf(item.subsection.items) : [item]))
}

/** Items per part (mode `parts`), in the page's order. */
export function partCounts(contents: Contents): { part: Part; count: number }[] {
  const counts = new Map<Part, number>()
  for (const section of contents.sections)
    for (const item of leavesOf(section.items)) {
      if (item.modName === 'label') continue
      const part = item.part ?? section.part ?? 'other'
      counts.set(part, (counts.get(part) ?? 0) + 1)
    }
  return PART_ORDER.filter((part) => counts.has(part)).map((part) => ({
    part,
    count: counts.get(part) ?? 0,
  }))
}

/**
 * One section's share of a part (mode `parts`): the section's own items in its own part, and in
 * another part the items whose names moved them there (`moved`).
 */
export interface Block {
  section: Section
  part: Part
  items: Item[]
  moved: boolean
}

/** The blocks of each part, sections in the teacher's order. */
export function blocksByPart(contents: Contents): Map<Part, Block[]> {
  const byPart = new Map<Part, Block[]>()
  const add = (block: Block) => byPart.set(block.part, [...(byPart.get(block.part) ?? []), block])
  for (const section of contents.sections) {
    const own = section.part ?? 'other'
    const parts = new Map<Part, Item[]>()
    for (const item of section.items) {
      const part = item.part ?? own
      parts.set(part, [...(parts.get(part) ?? []), item])
    }
    // A section with only a summary still shows, in its own part.
    if (section.items.length === 0) add({ section, part: own, items: [], moved: false })
    for (const part of PART_ORDER) {
      const items = parts.get(part)
      if (items) add({ section, part, items, moved: part !== own })
    }
  }
  return byPart
}

/** A link's service in words ("YouTube"), or its domain. */
export function linkPlace(link: { domain: string; service: string | null }): string {
  switch (link.service) {
    case 'youtube':
      return 'YouTube'
    case 'sharepoint':
      return /(^|\.)upt/i.test(link.domain) ? 'UPT SharePoint' : 'SharePoint'
    case 'onedrive':
      return /(^|\.)upt/i.test(link.domain) ? 'UPT OneDrive' : 'OneDrive'
    case 'teams':
      return 'Microsoft Teams'
    case 'google':
      return 'Google Drive'
    case 'dropbox':
      return 'Dropbox'
    case 'zoom':
      return 'Zoom'
    default:
      return link.domain
  }
}

/** An academic year as people write it: `2026-2027` → "2026–2027". */
export const academicYear = (value: string) => value.replace('-', '–')

/**
 * A course's code in words: "DSA, year 4, semester 1, elective". Without a year or semester those
 * parts are left out; without a code, the short name Campus Virtual gives.
 */
export function useCourseMeta() {
  const { t } = useTranslation()
  return (code: CourseCode, shortName: string) =>
    [
      code.code ?? shortName,
      code.year !== null ? t('course.meta.year', { year: code.year }) : null,
      code.semester === 12
        ? t('course.meta.wholeYear')
        : code.semester !== null
          ? t('course.meta.semester', { semester: code.semester })
          : null,
      code.elective ? t('course.meta.elective') : null,
    ]
      .filter(Boolean)
      .join(', ')
}

/**
 * Grades in the app's language, from Campus Virtual's raw values: "8.50 / 10" ("8,50 / 10" in
 * Romanian), "85 %". A grade that isn't a number (a scale's "Admis", a letter) comes in Moodle's
 * words (`text`), without a percentage: that would only be its place on the scale.
 */
export function useGradeFormat() {
  const { i18n } = useTranslation()
  const locale = i18n.resolvedLanguage === 'ro' ? 'ro-RO' : 'en-GB'
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
      value,
    )
  const whole = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)
  return {
    grade: (value: GradeValue) =>
      value.text || (value.grade === null ? null : `${number(value.grade)} / ${whole(value.max)}`),
    percent: (value: GradeValue) =>
      value.percentage === null || value.text
        ? null
        : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value.percentage)} %`,
  }
}
