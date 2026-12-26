import { en, type I18nKey, type TranslationDict } from './dictionaries/en';
import { pt } from './dictionaries/pt';
import { fr } from './dictionaries/fr';
import { de } from './dictionaries/de';
import { es } from './dictionaries/es';
import { it } from './dictionaries/it';
import { ja } from './dictionaries/ja';
import type { LocaleCode } from './types';

export { SUPPORTED_LOCALES, LOCALE_META, isSupportedLocale, resolveLocaleFromTag } from './types';
export type { LocaleCode, LocaleMeta } from './types';
export type { I18nKey, TranslationDict } from './dictionaries/en';

export const DICTIONARIES: Record<LocaleCode, TranslationDict> = {
  en,
  pt,
  fr,
  de,
  es,
  it,
  ja,
};

export function tBuild(locale: LocaleCode, key: I18nKey): string {
  return DICTIONARIES[locale][key];
}
