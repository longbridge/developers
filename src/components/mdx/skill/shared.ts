import type { Locale } from '@longbridge/openapi-utils'

// Shared bits for the Skill page sections (1:1 port of the legacy VitePress
// `Skill.vue`). Kept tiny on purpose: only what more than one section needs.

/**
 * Legacy `theme/utils/region.ts` resolved this from VITE_SITE_HOSTNAME at
 * runtime. Here the global hostname is the source of truth and the
 * region-hostname-rewrite integration (src/integrations/) swaps it for the
 * regional site in the built output, so a literal is both correct and what
 * the rewrite pairs match on.
 */
export const siteHostname = 'https://open.longbridge.com'

export const CHATGPT_APP_URL = 'https://chatgpt.com/plugins/longbridge'
export const CLAUDE_CONNECTOR_URL = 'https://claude.ai/directory/longbridge'

/** Legacy `localePfx`: '' for en, '/zh-CN' / '/zh-HK' otherwise. */
export function localePfx(locale: Locale): string {
  if (locale === 'zh-CN') return '/zh-CN'
  if (locale === 'zh-HK') return '/zh-HK'
  return ''
}

export const SKILLS_REPO_URL = 'https://github.com/longbridge/skills'
export const SKILLS_SH_URL = 'https://www.skills.sh/longbridge/skills'

/** Installs every Longbridge Skill globally (Get started card, Markdown twin). */
export const SKILLS_INSTALL_ALL_CMD = 'npx skills add longbridge/skills -g'

/** Installs a single Skill (catalog modal CLI tab, Markdown twin). */
export function skillInstallCmd(pkg: string): string {
  return `${SKILLS_INSTALL_ALL_CMD} --skill ${pkg}`
}
