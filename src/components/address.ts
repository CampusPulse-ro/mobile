/** A web page's address: the only kind that opens in the browser. */
export const isWebAddress = (url: string): boolean => /^https?:\/\/[^/]/i.test(url)

/** A mail address or a phone number, for the mail or the phone app. */
export const isContactAddress = (url: string): boolean => /^(mailto|tel):/i.test(url)
