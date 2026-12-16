/**
 * `/pricing` 页的 Markdown 版（`/pricing.md`，llms.txt 指给 AI 读的那份）。
 *
 * 网页整页是一个 `<Pricing />` 组件，.md 原来只剩这个标签。这里把网页上的文字写成 Markdown：
 * 简介、免费项、各档位功能对比表、常见问题。文案和对比表与网页组件同一份数据
 * （Pricing.tsx 导出的 PRICING_COPY、PRICING_MATRIX）。
 *
 * 付费套餐区块（套餐、开通说明、价格）网页按 isUSUser() 对美国用户隐藏，而 .md 是构建时生成的
 * 静态文件、分不出访问者地区，所以这里不写这一段，只留一句话指向网页，由网页按地区决定显示什么。
 */

import type { Locale } from '@longbridge/openapi-utils'
import { PRICING_COPY, PRICING_MATRIX } from '../components/mdx/Pricing'
import { localePfx, siteHostname } from '../components/mdx/skill/shared'
import { inlineHtmlToMarkdown } from './inline-html-markdown'

const INCLUDED = '✓'
const NOT_INCLUDED = '—'

/** 付费套餐区块的替代句，`[]` 里的文字链接到本语言的网页价格页。 */
const PAID_PLANS_NOTE: Record<Locale, (link: string) => string> = {
  en: (link) => `Paid market data plans are listed on the [web page](${link}) and are not available in every region.`,
  'zh-CN': (link) => `付费行情套餐请在 [网页](${link}) 上查看，部分地区不提供。`,
  'zh-HK': (link) => `付費行情套餐請在 [網頁](${link}) 上查看，部分地區不提供。`,
}

/** 生成 `<Pricing />` 的 Markdown。 */
export function pricingPageMarkdown(locale: Locale): string {
  const t = PRICING_COPY[locale] ?? PRICING_COPY.en
  const out: string[] = []

  out.push(`**${t.hero.title1}** ${t.hero.title2}`, '', inlineHtmlToMarkdown(t.hero.desc), '')

  out.push(`## ${t.free.price}`, '')
  for (const item of t.free.items) out.push(`- **${item.title}**: ${inlineHtmlToMarkdown(item.desc)}`)
  out.push('')

  const note = PAID_PLANS_NOTE[locale] ?? PAID_PLANS_NOTE.en
  out.push(note(`${siteHostname}${localePfx(locale)}/pricing`), '')

  const { plans, matrix } = t.comparison
  out.push(`## ${t.comparison.title}`, '')
  out.push(`| | ${plans.map((p) => `${p.label} (${p.tag})`).join(' | ')} |`)
  out.push(`|---|${plans.map(() => ':---:').join('|')}|`)
  matrix.forEach((row, i) => {
    const cells = (PRICING_MATRIX[i] ?? []).map((v) => (v ? INCLUDED : NOT_INCLUDED))
    out.push(`| ${tableCell(row.f)} | ${cells.join(' | ')} |`)
  })
  out.push('')

  out.push(`## ${t.faq.title}`, '')
  for (const item of t.faq.items) out.push(`### ${item.q}`, '', inlineHtmlToMarkdown(item.a), '')

  return out.join('\n').trimEnd()
}

/** 表格单元格不能换行、不能有竖线。 */
function tableCell(text: string): string {
  return text
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\|/g, '\\|')
    .trim()
}
