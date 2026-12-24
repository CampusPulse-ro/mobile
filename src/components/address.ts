/** A web page's address: the only kind that opens in the browser. */
export const isWebAddress = (url: string): boolean => /^https?:\/\/[^/]/i.test(url)

/** An address of this site (`https://cv.upt.ro`), not of one whose name only begins like it. */
export const isUnder = (url: string, site: string): boolean =>
  url.toLowerCase().startsWith(`${site.toLowerCase().replace(/\/+$/, '')}/`)

/** A mail address or a phone number, for the mail or the phone app. */
export const isContactAddress = (url: string): boolean => /^(mailto|tel):/i.test(url)
