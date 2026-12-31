import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import el from './locales/el.json';
import en from './locales/en.json';

export const LANGUAGE_STORAGE_KEY = 'rhyolite_lang';

export interface LanguageOption {
  code: 'en' | 'el';
  label: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English' },
  { code: 'el', label: 'Ελληνικά' },
];

const SUPPORTED_CODES = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

export const resources = {
  en: { translation: en },
  el: { translation: el },
} as const;

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: [],
    },
  });

export function setAppLanguage(pref: string): void {
  const normalized = (pref || 'system').trim().toLowerCase();
  if (normalized === 'system') {
    try {
      localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    const browserLang = (typeof navigator !== 'undefined' ? navigator.language : 'en')
      .split('-')[0]
      .toLowerCase();
    const resolved = SUPPORTED_CODES.has(browserLang) ? browserLang : 'en';
    void i18n.changeLanguage(resolved);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = resolved;
    }
    return;
  }

  const resolved = SUPPORTED_CODES.has(normalized) ? normalized : 'en';
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, resolved);
  } catch {
    // ignore storage errors
  }
  void i18n.changeLanguage(resolved);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = resolved;
  }
}

export default i18n;
