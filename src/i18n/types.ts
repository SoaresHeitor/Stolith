export const SUPPORTED_LOCALES = ['en', 'pt', 'fr', 'de', 'es', 'it', 'ja'] as const;

export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];

export interface LocaleMeta {
  readonly code: LocaleCode;
  readonly shortLabel: string;
  readonly nativeName: string;
  readonly htmlLang: string;
}

export const LOCALE_META: Record<LocaleCode, LocaleMeta> = {
  en: { code: 'en', shortLabel: 'EN', nativeName: 'English', htmlLang: 'en' },
  pt: { code: 'pt', shortLabel: 'PT', nativeName: 'Português', htmlLang: 'pt' },
  fr: { code: 'fr', shortLabel: 'FR', nativeName: 'Français', htmlLang: 'fr' },
  de: { code: 'de', shortLabel: 'DE', nativeName: 'Deutsch', htmlLang: 'de' },
  es: { code: 'es', shortLabel: 'ES', nativeName: 'Español', htmlLang: 'es' },
  it: { code: 'it', shortLabel: 'IT', nativeName: 'Italiano', htmlLang: 'it' },
  ja: { code: 'ja', shortLabel: 'JA', nativeName: '日本語', htmlLang: 'ja' },
};

export function isSupportedLocale(value: string | null | undefined): value is LocaleCode {
  if (!value) return false;
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function resolveLocaleFromTag(tag: string | null | undefined): LocaleCode | null {
  if (!tag) return null;
  const normalized = tag.trim().toLowerCase();
  if (isSupportedLocale(normalized)) return normalized;
  const base = normalized.split('-')[0] ?? '';
  return isSupportedLocale(base) ? base : null;
}
