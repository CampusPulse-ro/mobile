/** A copy older than this is shown, and read again behind it. */
const OLD = 15 * 60_000

/**
 * Something the API answers at once with what it last read from Campus Virtual, and when that was
 * (`asOf`). When that is a while ago, `show` puts it on the screen and Campus Virtual is read now:
 * there is something at once, and the newest a moment later. If that read fails, the error goes to
 * the screen, which then says how old what it shows is.
 */
export async function copyThenNow<T extends { asOf: string }>(
  read: (fresh: boolean) => Promise<T>,
  show: (copy: T) => void,
): Promise<T> {
  const copy = await read(false)
  // An API that doesn't say when read it just now.
  if (!(Date.now() - Date.parse(copy.asOf) > OLD)) return copy
  show(copy)
  return read(true)
}
