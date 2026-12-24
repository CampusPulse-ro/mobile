/** Sizes that Campus Virtual's HTML asks for, within what a screen can draw. */

const MOST_COLUMNS = 50
/** How many columns a cell takes. */
export const spanOf = (colspan: string | undefined): number =>
  Math.min(MOST_COLUMNS, Math.max(1, Math.floor(Number(colspan)) || 1))

/** Longer than any drawing or screenshot; one with a stranger shape is fitted into it. */
const TALLEST = 4000
/** A picture's height at this width, by the size it has or says it has. */
export const pictureHeight = (width: number, size: { width: number; height: number }): number =>
  Math.min(TALLEST, (width * size.height) / size.width)
