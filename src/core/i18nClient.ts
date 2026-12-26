import { isSupportedLocale, resolveLocaleFromTag, type LocaleCode } from '../i18n/types';

export type ClientDict = Record<string, string>;

const STORAGE_KEY = 'stolith:lang';
const cache = new Map<LocaleCode, ClientDict>();
let activeLocale: LocaleCode = 'en';
let activeDict: ClientDict | null = null;

export function getActiveLocale(): LocaleCode {
  return activeLocale;
}

export function getActiveDict(): ClientDict | null {
  return activeDict;
}

export function tClient(key: string, fallback: string): string {
  return activeDict?.[key] ?? fallback;
}

export function detectPreferredLocale(): LocaleCode {
  if (typeof window === 'undefined') return 'en';
  try {
    const param = new URLSearchParams(window.location.search).get('lang');
    const fromParam = resolveLocaleFromTag(param);
    if (fromParam) return fromParam;

    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isSupportedLocale(stored)) return stored;

    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const tag of langs) {
      const hit = resolveLocaleFromTag(tag);
      if (hit) return hit;
    }
  } catch {
    // Storage/URL access unavailable in restricted contexts; fall back to English SSR.
  }
  return 'en';
}

async function fetchDictionary(locale: LocaleCode): Promise<ClientDict | null> {
  const cached = cache.get(locale);
  if (cached) return cached;
  try {
    const res = await fetch(`/i18n/${locale}.json`, { cache: 'force-cache' });
    if (!res.ok) return null;
    const data = (await res.json()) as ClientDict;
    cache.set(locale, data);
    return data;
  } catch {
    return null;
  }
}

export function applyTranslations(dict: ClientDict, locale: LocaleCode): void {
  document.documentElement.lang = locale;

  const docTitleKey = document.body.dataset.i18nDocTitle;
  if (docTitleKey && dict[docTitleKey]) {
    document.title = dict[docTitleKey];
  } else if (document.body.dataset.i18nDocNodeName && dict['meta.title.node.suffix']) {
    document.title = `${document.body.dataset.i18nDocNodeName} ${dict['meta.title.node.suffix']}`;
  }

  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    if (key && dict[key] !== undefined) el.textContent = dict[key];
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder;
    if (key && dict[key] !== undefined) el.setAttribute('placeholder', dict[key]);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
    const key = el.dataset.i18nAria;
    if (key && dict[key] !== undefined) el.setAttribute('aria-label', dict[key]);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
    const key = el.dataset.i18nTitle;
    if (key && dict[key] !== undefined) el.setAttribute('title', dict[key]);
  });
}

export async function setLocale(locale: LocaleCode, persist = true): Promise<void> {
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors (private mode / quotas).
    }
  }

  const dict = await fetchDictionary(locale);
  if (!dict) return;

  activeLocale = locale;
  activeDict = dict;
  applyTranslations(dict, locale);

  const selectEl = document.getElementById('stolith-lang-select') as HTMLSelectElement | null;
  if (selectEl && selectEl.value !== locale) selectEl.value = locale;

  window.dispatchEvent(new CustomEvent('stolith:lang-change', { detail: { locale, dict } }));
}

export function initI18n(): void {
  const selectEl = document.getElementById('stolith-lang-select') as HTMLSelectElement | null;
  const preferred = detectPreferredLocale();

  if (selectEl) {
    selectEl.value = preferred;
    selectEl.addEventListener('change', () => {
      const next = resolveLocaleFromTag(selectEl.value);
      if (next) void setLocale(next, true);
    });
  }

  if (preferred !== 'en') {
    void setLocale(preferred, false);
  }
}
