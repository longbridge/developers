import type { Locale } from '@longbridge/openapi-utils'
import type { CatalogLocale } from './types'
import { augmentLocale } from './augment'
import { locale as enLocale } from './en'
import { locale as zhCNLocale } from './zh-CN'
import { locale as zhHKLocale } from './zh-HK'

const CATALOGS: Record<Locale, CatalogLocale> = {
  en: augmentLocale(enLocale),
  'zh-CN': augmentLocale(zhCNLocale),
  'zh-HK': augmentLocale(zhHKLocale),
}

/** Skill catalog for a page locale, with skills.json entries appended (legacy script 12–14). */
export function catalogLocaleFor(locale: Locale): CatalogLocale {
  return CATALOGS[locale] ?? CATALOGS.en
}
