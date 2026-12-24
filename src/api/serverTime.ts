/**
 * The time by our server's clock. A phone's own can be minutes or hours off, so what is compared with
 * a time Campus Virtual says (a message's, a post's) goes by this one.
 */
let ahead: number | null = null

/** Each answer of the API says when it was made (`Date`, to the second). */
export function heardServerTime(date: string | null) {
  const at = date ? Date.parse(date) : NaN
  if (!Number.isNaN(at)) ahead = at - Date.now()
}

/** The server's time now (ms); null until an answer has said it. */
export const serverNow = (): number | null => (ahead === null ? null : Date.now() + ahead)
