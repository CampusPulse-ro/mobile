import { useTranslation } from 'react-i18next'

import { LANGUAGES, setLanguage, type Language } from '@/i18n'

import { Segmented } from './Segmented'

/**
 * English / Română as D's segmented control (the web's `LanguageSwitch`); `short` says EN / RO
 * (the sign-in screen's top bar). The choice is saved on the device (see src/i18n).
 */
export function LanguageSwitch({ short = false }: { short?: boolean }) {
  const { t, i18n } = useTranslation()
  const current = (LANGUAGES as readonly string[]).includes(i18n.language)
    ? (i18n.language as Language)
    : 'en'
  return (
    <Segmented
      label={t('profile.language')}
      small={short}
      value={current}
      onChange={(language) => void setLanguage(language)}
      options={LANGUAGES.map((language: Language) => ({
        value: language,
        label: short ? language.toUpperCase() : t(`language.${language}`),
      }))}
    />
  )
}
