import type { components } from '@/api/schema'

type TimetableNote = components['schemas']['TimetableNoteResponse']

/**
 * The notes a student is shown under "For your year". The API's importer keeps every cell of the
 * faculty's spreadsheet that isn't a class: real notes (tutoring hours, sport, extra maths courses,
 * which room in which week, a course's teacher and times) but also the sheet's own scaffolding,
 * which means nothing in the app (23 of the 102 notes in stage and prod, 2026-11-30):
 *
 * - a marker's legend, "** the course is not elective", "*** SPORT": the app doesn't show the
 *   markers, so a short text after a `*` explains nothing;
 * - legend and heading lines: "Legenda", "Notatii: c -curs, s-seminar,", "Observatii:",
 *   "--vezi Legenda sali";
 * - stray fragments of one or two words: "EP (p)", "PC(l)", "ASPC 5", "Mec- Mecanica".
 *
 * Those are left out, and the markers are trimmed off the rest ("*** Disciplina SPORT…",
 * "SI (p)**"). Duplicates are shown once. An empty list hides the section.
 */
export function meaningfulNotes(notes: TimetableNote[]): string[] {
  const shown: string[] = []
  for (const note of notes) {
    const raw = note.text.trim()
    const text = raw.replace(MARKERS_AT_START, '').replace(MARKERS_AT_END, '').trim()
    const words = text.split(/\s+/).filter(Boolean).length
    const markerLegend = raw.startsWith('*') && words <= 5
    if (words < 3 || markerLegend || LEGEND.test(text) || shown.includes(text)) continue
    shown.push(text)
  }
  return shown
}

const MARKERS_AT_START = /^[\s*\-–—•.]+/
const MARKERS_AT_END = /[\s*]+$/
/** Lines that explain the sheet itself (Romanian, with or without diacritics). */
const LEGEND = /^(legend[aă]?|nota[tţț]ii|observa[tţț]ii|vezi legenda)\b/i
