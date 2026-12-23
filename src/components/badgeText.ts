/** Longer than this can't be read inside a 40 dp shape. */
const FITS = 7
const INITIALS = 4

/**
 * What a subject's shape holds. A short name (`MSA`, `Fizica`) stays as it is. Without one the
 * timetable gives the whole name: then its initials ("Algebra si geometrie" → `AG`), or the start of
 * a single long word ("Robotică" → `Robo`). The full name always stands next to the shape.
 */
export function badgeText(name: string): string {
  const text = name.trim()
  if (text.length <= FITS) return text
  const words = text.split(/[\s\-–,.:()/]+/).filter(Boolean)
  if (words.length < 2 || !/\s/.test(text)) {
    // A code of its own (`IoTCAEAI`) isn't cut; a word is.
    return /\p{Lu}.*\p{Lu}/u.test(text) ? text : text.slice(0, INITIALS)
  }
  return (
    words
      // Not "de", "si", "and"; but "IA" and "2".
      .filter((word) => word.length > 3 || /[\p{Lu}\d]/u.test(word))
      .map((word) => word[0].toLocaleUpperCase('ro'))
      .slice(0, INITIALS)
      .join('') || text.slice(0, INITIALS)
  )
}
