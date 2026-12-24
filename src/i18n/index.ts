import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './en.json'
import fr from './fr.json'
import ar from './ar.json'

export const languages = ['en', 'fr', 'ar'] as const
export type Language = typeof languages[number]
const saved = localStorage.getItem('app-language') || localStorage.getItem('account-language')
const initial: Language = saved === 'ar' || saved === 'العربية' ? 'ar' : saved === 'fr' || saved === 'Français' ? 'fr' : 'en'
function applyLanguage(language: string) {
  document.documentElement.lang = language
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
  localStorage.setItem('app-language', language)
}
applyLanguage(initial)
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
  lng: initial, fallbackLng: 'en', keySeparator: false, initAsync: false,
  interpolation: { escapeValue: false },
})
i18n.on('languageChanged', applyLanguage)
export function changeLanguage(language: Language) { void i18n.changeLanguage(language) }
export function tr(key: string, options?: { count?: number; [key: string]: unknown }): string {
  return String(i18n.t(key, { ...options, defaultValue: key }))
}
export function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(date)
}
export default i18n
