/**
 * `/pricing` 页的 Markdown 版（`/pricing.md`，llms.txt 指给 AI 读的那份）。
 *
 * 网页整页是一个 `<Pricing />` 组件，.md 原来只剩这个标签。这里把网页上的文字写成 Markdown：
 * 简介、免费项、实时行情套餐（覆盖范围和功能）、各档位功能对比表、常见问题。文案和对比表
 * 与网页组件同一份数据（Pricing.tsx 导出的 PRICING_COPY、PRICING_MATRIX）。
 * 套餐价格由网页在浏览器里实时向行情商店接口取，构建时拿不到，这里不写价格。
 */

import type { Locale } from '@longbridge/openapi-utils'
import { PRICING_COPY, PRICING_MATRIX } from '../components/mdx/Pricing'
import { inlineHtmlToMarkdown } from './inline-html-markdown'

const INCLUDED = '✓'
const NOT_INCLUDED = '—'

/** 生成 `<Pricing />` 的 Markdown。 */
export function pricingPageMarkdown(locale: Locale): string {
  const t = PRICING_COPY[locale] ?? PRICING_COPY.en
  const out: string[] = []

  out.push(`**${t.hero.title1}** ${t.hero.title2}`, '', inlineHtmlToMarkdown(t.hero.desc), '')

  out.push(`## ${t.free.price}`, '')
  for (const item of t.free.items) out.push(`- **${item.title}**: ${inlineHtmlToMarkdown(item.desc)}`)
  out.push('')

  out.push(`## ${t.realtime.title}`, '', inlineHtmlToMarkdown(t.realtime.desc), '')
  for (const plan of t.plan.items) {
    out.push(`### ${plan.name}`, '')
    out.push(plan.tagline, '', [plan.market, plan.badge, plan.coverage].filter(Boolean).join(' · '), '')
    for (const feat of plan.feats) out.push(`- ${feat}`)
    out.push('')
  }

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
