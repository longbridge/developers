/**
 * `<McpTools />` 的 Markdown 版：把 MCP 工具清单（.data/mcp-tools.json，构建时由
 * src/integrations/prebuild-mcp-tools.ts 拉取）写成文字，给文档页 `.md` 用。
 *
 * 内容和网页组件 src/components/mdx/McpTools.tsx 一致：每个工具一节（工具名、标题、说明），
 * 下面列参数（名称、类型、是否必填、说明、枚举、默认值）。按页面语言取 `locales` 覆盖层，
 * 覆盖层没有的标题、说明、参数说明回退英文。工具顺序与清单一致。
 */

import type { Locale } from '@longbridge/openapi-utils'

export interface McpToolSchemaProperty {
  type?: string | string[]
  description?: string
  enum?: unknown[]
  default?: unknown
}

export interface McpTool {
  name: string
  title?: string
  description?: string
  inputSchema?: {
    properties?: Record<string, McpToolSchemaProperty>
    required?: string[]
  }
}

export interface McpToolLocaleText {
  title?: string
  description?: string
  /** 参数名 → 参数说明 */
  properties?: Record<string, string>
}

export interface McpToolsPayload {
  tools: McpTool[]
  locales?: Record<string, { tools?: Record<string, McpToolLocaleText> }>
}

// 与网页组件 McpTools.tsx 的 STRINGS 同一套措辞。
// 冒号随语言：英文半角加空格，中文全角，避免中英混排的标点问题（autocorrect）。
const LABELS: Record<Locale, { params: string; noParams: string; required: string; enum: string; default: string }> = {
  en: { params: 'Parameters:', noParams: 'No parameters.', required: 'required', enum: 'Enum: ', default: 'Default: ' },
  'zh-CN': { params: '参数：', noParams: '无参数。', required: '必填', enum: '枚举：', default: '默认：' },
  'zh-HK': { params: '參數：', noParams: '無參數。', required: '必填', enum: '枚舉：', default: '預設：' },
}

/** 生成工具清单的 Markdown；清单为空时返回 undefined，由调用方决定保留原标签。 */
export function mcpToolsMarkdown(payload: McpToolsPayload | undefined, locale: Locale): string | undefined {
  const tools = payload?.tools
  if (!Array.isArray(tools) || tools.length === 0) return undefined
  const labels = LABELS[locale] ?? LABELS.en
  const overlay = payload?.locales?.[locale]?.tools ?? {}
  return tools.map((tool) => toolMarkdown(tool, overlay[tool.name], labels)).join('\n\n')
}

function toolMarkdown(tool: McpTool, localized: McpToolLocaleText | undefined, labels: (typeof LABELS)[Locale]): string {
  const title = oneLine(localized?.title ?? tool.title)
  const lines = [`### \`${tool.name}\`${title ? ` ${title}` : ''}`]
  const description = (localized?.description ?? tool.description ?? '').trim()
  if (description) lines.push('', description)

  const properties = Object.entries(tool.inputSchema?.properties ?? {})
  if (properties.length === 0) {
    lines.push('', labels.noParams)
    return lines.join('\n')
  }
  const required = new Set(tool.inputSchema?.required ?? [])
  lines.push('', labels.params, '')
  for (const [name, def] of properties) {
    const meta = [formatType(def.type), required.has(name) ? labels.required : ''].filter(Boolean).join(', ')
    const parts = [oneLine(localized?.properties?.[name] ?? def.description)]
    if (def.enum?.length) parts.push(`${labels.enum}${def.enum.map((v) => `\`${JSON.stringify(v)}\``).join(' | ')}`)
    if (def.default !== undefined) parts.push(`${labels.default}\`${formatValue(def.default)}\``)
    const text = joinParts(parts.filter(Boolean))
    lines.push(`- \`${name}\`${meta ? ` (${meta})` : ''}${text ? `: ${text}` : ''}`)
  }
  return lines.join('\n')
}

function formatType(type: McpToolSchemaProperty['type']): string {
  return Array.isArray(type) ? type.join(' | ') : (type ?? '')
}

/** 字符串原样，其余（数字、布尔、null、数组）按 JSON 写，数组不会被拼成 `a,b`。 */
function formatValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value)
}

/** 拼接说明、枚举、默认值：前一段以中文标点结尾时不加空格（`国家代码。枚举：…`），否则用一个空格。 */
function joinParts(parts: string[]): string {
  return parts.reduce((acc, part) => (acc === '' ? part : /[\u3000-\u303f\uff00-\uffef]$/.test(acc) ? acc + part : `${acc} ${part}`), '')
}

/** 列表项和标题里不能换行，多行说明压成一行。 */
function oneLine(text: string | undefined): string {
  return (text ?? '').replace(/\s*\n\s*/g, ' ').trim()
}
