import type { components } from '@/api/schema'

type Schemas = components['schemas']
/** What a block of the timetable says about where it comes from (an older API says neither). */
type Block = Pick<Schemas['TimetableResponse'], 'from' | 'to' | 'importedAt' | 'pickTimeAgain'>

/** When the faculty's workbook with this day's classes was loaded; null: not said. */
export const importedAt = (blocks: Block[], day: string) =>
  blocks.find((block) => block.from <= day && day <= block.to)?.importedAt ?? null

/** The subjects whose picked time an import took away, each once: every block names them. */
export const toPickAgain = (blocks: Block[]) => [
  ...new Map(
    blocks.flatMap((block) => block.pickTimeAgain ?? []).map((one) => [one.subjectId, one]),
  ).values(),
]
