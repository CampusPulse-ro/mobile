import type { components } from '@/api/schema'

type TimetableNote = components['schemas']['TimetableNoteResponse']

/**
 * The notes a student is shown under "For your year". The API's importer keeps every cell of the
 * faculty's spreadsheet that isn't a class: real notes (tutoring hours, sport, extra maths courses,
 * which room in which week, a course's teacher and times) but also the sheet's own scaffolding,
 * which means nothing in the app (23 of the 102 notes in stage and prod, 2026-11-30):
 *
 * - a marker's legend, "** the course is not elective", "*** SPORT": the app doesn't show the
 *   markers, so a short text after a `*` explains nothing. One with a digit in it (a day, an hour, a
 *   room, a week) is information and stays: "* Curs: Joi 12-14 sala A204";
 * - the notation legend ("Notatii: c -curs, s-seminar,"), which explains abbreviations the app
 *   doesn't use;
 * - a heading with next to nothing after it: "Legenda", "Observatii:", "--vezi Legenda sali". One
 *   followed by a real note ("Observații: din săptămâna 8 …") stays, whole;
 * - stray fragments of one or two words: "EP (p)", "PC(l)", "ASPC 5", "Mec- Mecanica".
 *
 * Those are left out, and the markers are trimmed off the rest ("*** Disciplina SPORT…",
 * "SI (p)**"). A note that differs from an earlier one only in spacing or case is shown once. An
 * empty list hides the section.
 */
export function meaningfulNotes(notes: TimetableNote[]): string[] {
  const shown: string[] = []
  const seen = new Set<string>()
  for (const note of notes) {
    const raw = note.text.trim()
    const text = raw.replace(MARKERS_AT_START, '').replace(MARKERS_AT_END, '').trim()
    const words = wordCount(text)
    const markerLegend = raw.startsWith('*') && words <= 5 && !/\d/.test(text)
    const bareHeading = HEADING.test(text) && wordCount(text.replace(HEADING, '')) < 3
    const same = text.toLowerCase().replace(/\s+/g, '')
    if (words < 3 || markerLegend || NOTATION.test(text) || bareHeading || seen.has(same)) continue
    seen.add(same)
    shown.push(text)
  }
  return shown
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

const MARKERS_AT_START = /^[\s*\-–—•.]+/
const MARKERS_AT_END = /[\s*]+$/
/** The sheet's notation legend (Romanian, with or without diacritics). */
const NOTATION = /^nota[tţț]ii\b/i
/**
 * A heading word of the sheet, with the punctuation after it. The word's end is checked with the
 * Romanian letters spelled out: `\b` doesn't count "ă" as a letter, so "Legendă" ended at "Legend".
 */
const HEADING = /^(legend[aă]?|observa[tţț]ii|vezi legend[aă]?)(?![a-z0-9ăâîșşțţ])[\s:.,-]*/i
