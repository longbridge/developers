/**
 * `/skill` 页的 Markdown 版（`/skill.md`，llms.txt 指给 AI 读的那份）。
 *
 * 网页整页是一个 `<Skill />` 组件，.md 原来只剩这个标签。这里把网页上的文字按区块写成 Markdown：
 * 简介、支持的 AI 工具、Skill 目录（每个 Skill 的名称、包名、能力说明、示例提问、安装命令）、
 * 能力清单、开始使用（安装方式和命令）。文案和网页组件同一份数据（各区块导出的文案、
 * skill-catalog、shared.ts 里的安装命令），只换展示形式；复制按钮、标签页、弹窗这类交互不输出。
 */

import type { Locale } from '@longbridge/openapi-utils'
import { catalogLocaleFor } from '../components/mdx/skill-catalog'
import { capCopyFor, capGroupsFor } from '../components/mdx/skill/SkillCapSection'
import { SKILL_CATALOG_COPY } from '../components/mdx/skill/SkillCatalogSection'
import { SKILL_GET_STARTED_COPY } from '../components/mdx/skill/SkillGetStartedSection'
import { SKILL_AGENTS, SKILL_HERO_COPY } from '../components/mdx/skill/SkillHeroSection'
import {
  SKILLS_INSTALL_ALL_CMD,
  SKILLS_REPO_URL,
  SKILLS_SH_URL,
  localePfx,
  siteHostname,
  skillInstallCmd,
} from '../components/mdx/skill/shared'
import { inlineHtmlToMarkdown } from './inline-html-markdown'

const pick = <T>(copy: Record<string, T>, locale: Locale): T => copy[locale] ?? copy.en

/** 生成 `<Skill />` 的 Markdown。 */
export function skillPageMarkdown(locale: Locale): string {
  const hero = pick(SKILL_HERO_COPY, locale).hero
  const catalogCopy = pick(SKILL_CATALOG_COPY, locale).catalog
  const catalog = catalogLocaleFor(locale)
  const cap = capCopyFor(locale).cap
  const start = pick(SKILL_GET_STARTED_COPY, locale).getstarted
  const pfx = localePfx(locale)
  const out: string[] = []

  out.push(`**${hero.title1}**: ${hero.title2}`, '')
  out.push(inlineHtmlToMarkdown(hero.desc), '')
  out.push(inlineHtmlToMarkdown(hero.chatgptLine), '')
  out.push(`${hero.agentsLabel}: ${SKILL_AGENTS.map((a) => a.name).join(', ')}`, '')

  out.push(`## ${catalogCopy.title}`, '')
  for (const skill of catalog.skills) {
    out.push(`### ${skill.name}`, '')
    out.push(`\`${skill.pkg}\` · ${skill.tools} ${catalogCopy.tools}`, '')
    out.push(skill.desc, '')
    if (skill.prompt) out.push(`${catalog.ui.modalPromptLabel}: ${skill.prompt}`, '')
    out.push(`${catalog.ui.modalInstallLabel}:`, '', '```bash', skillInstallCmd(skill.pkg), '```', '')
  }

  out.push(`## ${cap.title}`, '', cap.desc, '')
  for (const group of capGroupsFor(locale)) {
    out.push(`### ${group.label}`, '')
    for (const item of group.items) out.push(`- ${inlineHtmlToMarkdown(item)}`)
    out.push('')
  }

  out.push(`## ${start.title}`, '')
  out.push(`### ${start.card1.title}`, '', start.card1.desc, '', '```text', start.installCmd, '```', '')
  out.push(`### ${start.card2.title}`, '', start.card2.desc, '')
  out.push(`[${start.card2.cta}](${siteHostname}/skill/longbridge-all.zip)`, '')
  out.push(`### ${start.card3.title}`, '', start.card3.desc, '', '```bash', SKILLS_INSTALL_ALL_CMD, '```', '')
  out.push(
    `${start.footer.also} [skills.sh](${SKILLS_SH_URL}) ${start.footer.and} [GitHub](${SKILLS_REPO_URL}). ` +
      `[${start.footer.guide}](${siteHostname}${pfx}/skill/install)`
  )

  return out.join('\n').trimEnd()
}
