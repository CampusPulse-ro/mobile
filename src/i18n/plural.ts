/**
 * Hermes on Android ships no `Intl.PluralRules`. i18next then knows only "one" and "other", so
 * Romanian's "few" never shows ("în 10 de zile" instead of "în 10 zile"). This installs the app's
 * two languages' cardinal rules (CLDR) when the engine has none; ordinals aren't used.
 */
type Category = 'one' | 'few' | 'other'

/** CLDR cardinal rules: English one (1); Romanian one (1), few (0, 2–19, 101–119…, decimals). */
function cardinal(language: string, n: number): Category {
  const integer = Number.isInteger(n)
  if (n === 1 && integer) return 'one'
  if (language !== 'ro') return 'other'
  const mod100 = Math.abs(n) % 100
  if (!integer || n === 0 || (mod100 >= 1 && mod100 <= 19)) return 'few'
  return 'other'
}

class PluralRules {
  private readonly language: string
  private readonly ordinal: boolean

  constructor(locales?: string | string[], options?: { type?: 'cardinal' | 'ordinal' }) {
    const first = Array.isArray(locales) ? locales[0] : locales
    this.language = (first ?? 'en').slice(0, 2).toLowerCase()
    this.ordinal = options?.type === 'ordinal'
  }

  select(n: number): Category {
    return this.ordinal ? 'other' : cardinal(this.language, Number(n))
  }

  resolvedOptions() {
    return {
      locale: this.language,
      type: this.ordinal ? 'ordinal' : 'cardinal',
      pluralCategories: this.ordinal
        ? ['other']
        : this.language === 'ro'
          ? ['one', 'few', 'other']
          : ['one', 'other'],
    }
  }
}

if (typeof Intl !== 'undefined' && typeof Intl.PluralRules !== 'function') {
  Object.assign(Intl, { PluralRules })
}
