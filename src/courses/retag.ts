/**
 * What the student said a course's sections are ("This section is…"), as they stand in the course's
 * contents. The API keeps exactly the map it gets, so a change is sent with all the others.
 */
import type { Contents, Part, Section } from './api'

/** A section's part as the student sets it (`null`: back to what its name says). */
export interface Retag {
  sectionId: number
  part: Part | null
}

/**
 * Undo: the page as it was. Not only the one section back: a course can stop being grouped by a
 * change (its only lecture section moved), and its contents then don't say the others any more.
 */
export interface Restore {
  before: Contents
}

/** The student's own: section id → part. */
export function retagsOf(contents: Contents): Record<string, Part> {
  const parts: Record<string, Part> = {}
  const visit = (sections: Section[]) => {
    for (const section of sections) {
      if (section.retagged && section.part) parts[String(section.id)] = section.part
      visit(section.items.flatMap((item) => (item.subsection ? [item.subsection] : [])))
    }
  }
  visit(contents.sections)
  return parts
}

/** All of them with this change: what goes out. */
export function retagsWith(contents: Contents, change: Retag | Restore): Record<string, Part> {
  if ('before' in change) return retagsOf(change.before)
  const { sectionId, part } = change
  const parts = retagsOf(contents)
  if (part === null) delete parts[String(sectionId)]
  else parts[String(sectionId)] = part
  return parts
}

/** These contents with the change, as the API will answer them (a reset waits for its answer). */
export function withRetag(contents: Contents, change: Retag | Restore): Contents {
  if ('before' in change) return change.before
  const { sectionId, part } = change
  if (contents.mode !== 'parts') return contents
  // The section and what it holds; a subsection follows unless its own name says its part.
  const move = (section: Section, inherited: boolean): Section => {
    const own = section.id === sectionId
    if (own && part === null) return { ...section, retagged: false }
    const takes = own || (inherited && section.partSource !== 'section')
    return {
      ...section,
      ...(takes ? { part, partSource: 'student' as const } : {}),
      ...(own ? { retagged: true } : {}),
      items: section.items.map((item) => ({
        ...item,
        ...(takes ? { part, partSource: 'student' as const, movedFrom: null } : {}),
        subsection: item.subsection ? move(item.subsection, takes) : null,
      })),
    }
  }
  return { ...contents, sections: contents.sections.map((section) => move(section, false)) }
}
