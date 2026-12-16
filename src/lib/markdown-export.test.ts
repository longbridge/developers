import { describe, expect, it } from 'vitest'
import { hasH1, parseAttrs, renderMarkdownExport } from './markdown-export'
import type { McpToolsPayload } from './mcp-tools-markdown'
import { PRICING_COPY } from '../components/mdx/Pricing'

describe('renderMarkdownExport', () => {
  it('正文没有一级标题时，开头补 frontmatter title；命令行块里的 # 注释不算标题', () => {
    const body = '\nGet dividend history.\n\n<CliCommand>\n# Dividends of Tesla\nlongbridge dividend TSLA.US\n</CliCommand>\n\n## Parameters\n'
    const md = renderMarkdownExport({ title: 'Dividends', body, locale: 'en' })
    expect(md.split('\n')[0]).toBe('# Dividends')
    expect(md).toContain('Get dividend history.')
    // 命令行块原样保留
    expect(md).toContain('<CliCommand>\n# Dividends of Tesla')
  })

  it('已有一级标题（代码块外）时不重复补；代码块里的 # 不算', () => {
    const withH1 = '# Getting Started\n\nIntro.\n'
    expect(renderMarkdownExport({ title: 'Getting Started', body: withH1, locale: 'en' })).toBe(withH1)
    const onlyInCode = 'Intro.\n\n```bash\n# not a heading\nls\n```\n'
    expect(hasH1(onlyInCode)).toBe(false)
    expect(renderMarkdownExport({ title: 'Intro', body: onlyInCode, locale: 'en' }).startsWith('# Intro\n\n')).toBe(true)
  })

  it('SDKLinks 展开成方法名和各语言 SDK 参考链接，网址与网页组件同一套规则', () => {
    const body = 'Text.\n\n<SDKLinks module="quote" klass="QuoteContext" method="brokers" />\n\n## Parameters\n'
    const md = renderMarkdownExport({ title: 'Brokers', body, locale: 'zh-CN' })
    expect(md).not.toContain('<SDKLinks')
    expect(md).toContain('## SDK Links')
    expect(md).toContain('SDK 方法：`brokers`')
    expect(md).toContain(
      '- Python: [longbridge.openapi.QuoteContext.brokers](https://longbridge.github.io/openapi/python/reference_all/#longbridge.openapi.QuoteContext.brokers)'
    )
    expect(md).toContain('- Go: [QuoteContext.Brokers](https://pkg.go.dev/github.com/longbridge/openapi-go/quote#QuoteContext.Brokers)')
    // C++ 走锚点表
    expect(md).toContain('classlongbridge_1_1quote_1_1_quote_context.html#af818331256982c8132844bc0f38183fb')
  })

  it('SDKLinks 的 :title="false" 不出小标题，hideGo 去掉 Go 行', () => {
    const body = '<SDKLinks :title="false" module="trade" klass="TradeContext" method="set_on_grid_order_changed" java="setOnGridOrderChange" hideGo />\n'
    const md = renderMarkdownExport({ title: 'Trade Push', body, locale: 'en' })
    expect(md).not.toContain('## SDK Links')
    expect(md).toContain('SDK method: `set_on_grid_order_changed`')
    expect(md).not.toContain('- Go:')
    expect(md).toContain('TradeContext.setOnGridOrderChange')
  })

  it('QuotePermission 换成所需行情权限说明，文字取 quote-permissions.yaml，按页面语言', () => {
    const body = 'Push.\n\n<QuotePermission command="brokers" />\n\n<SDKLinks module="quote" klass="QuoteContext" method="set_on_brokers" />\n'
    const en = renderMarkdownExport({ title: 'Brokers', body, locale: 'en' })
    expect(en).not.toContain('<QuotePermission')
    expect(en).toMatch(/^> \*\*Quote Permission Required · .+\*\*$/m)
    expect(en).toContain('> _OpenAPI quote perms are separate from App/Web perms_')
    const hk = renderMarkdownExport({ title: '經紀隊列', body, locale: 'zh-HK' })
    expect(hk).toMatch(/^> \*\*行情權限要求 · .+\*\*$/m)
  })

  it('代码块和行内代码里的组件示例原样保留', () => {
    const body =
      '# Style\n\nUse the `<SDKLinks module="trade" method="x" />` tag:\n\n```markdown\n<SDKLinks module="trade" klass="TradeContext" method="submit_order" />\n```\n'
    expect(renderMarkdownExport({ title: 'Style', body, locale: 'en' })).toBe(body)
  })
})

const MCP_TOOLS: McpToolsPayload = {
  tools: [
    {
      name: 'macrodata_indicators',
      title: 'Macro Data Indicators',
      description: 'List macroeconomic indicators.',
      inputSchema: {
        properties: {
          country: { type: 'string', description: 'Country code.', enum: ['US', 'HK'] },
          limit: { type: ['integer', 'null'], description: 'Max rows.', default: 20 },
        },
        required: ['country'],
      },
    },
    { name: 'finance_calendar', title: 'Finance Calendar', description: 'Upcoming finance events.' },
  ],
  locales: {
    'zh-CN': {
      tools: {
        macrodata_indicators: { title: '宏观指标', description: '列出宏观经济指标。', properties: { country: '国家代码。' } },
      },
    },
  },
}

describe('renderMarkdownExport · McpTools', () => {
  const body = '# Tools\n\n## Available tools\n\n<McpTools />\n'

  it('展开成工具清单：工具名、标题、说明，参数带类型、必填、枚举和默认值', () => {
    const md = renderMarkdownExport({ title: 'Tools', body, locale: 'en', mcpTools: MCP_TOOLS })
    expect(md).not.toContain('<McpTools')
    expect(md).toContain('### `macrodata_indicators` Macro Data Indicators\n\nList macroeconomic indicators.')
    expect(md).toContain('- `country` (string, required): Country code. Enum: `"US"` | `"HK"`')
    expect(md).toContain('- `limit` (integer | null): Max rows. Default: `20`')
    expect(md).toContain('### `finance_calendar` Finance Calendar\n\nUpcoming finance events.\n\nNo parameters.')
    expect(md.indexOf('macrodata_indicators')).toBeLessThan(md.indexOf('finance_calendar'))
  })

  it('按页面语言取 locales 覆盖层，覆盖层没有的回退英文', () => {
    const cn = renderMarkdownExport({ title: '工具', body, locale: 'zh-CN', mcpTools: MCP_TOOLS })
    expect(cn).toContain('### `macrodata_indicators` 宏观指标\n\n列出宏观经济指标。\n\n参数：')
    expect(cn).toContain('- `country` (string, 必填): 国家代码。枚举：`"US"` | `"HK"`')
    expect(cn).toContain('- `limit` (integer | null): Max rows. 默认：`20`')
    expect(cn).toContain('### `finance_calendar` Finance Calendar\n\nUpcoming finance events.\n\n无参数。')
    const hk = renderMarkdownExport({ title: '工具', body, locale: 'zh-HK', mcpTools: MCP_TOOLS })
    expect(hk).toContain('### `macrodata_indicators` Macro Data Indicators')
    expect(hk).toContain('參數：')
  })

  it('没有工具数据（未传或空清单）时组件标签原样保留；行内代码里的标签不展开', () => {
    expect(renderMarkdownExport({ title: 'Tools', body, locale: 'en' })).toBe(body)
    expect(renderMarkdownExport({ title: 'Tools', body, locale: 'en', mcpTools: { tools: [] } })).toBe(body)
    const inline = '# Style\n\nUse `<McpTools />` here.\n'
    expect(renderMarkdownExport({ title: 'Style', body: inline, locale: 'en', mcpTools: MCP_TOOLS })).toBe(inline)
  })
})

describe('renderMarkdownExport · 整页组件', () => {
  const sizeOf = (text: string) => new TextEncoder().encode(text).length

  it('Skill 展开成简介、Skill 目录、能力清单和安装方式，三种语言都超过 2 KB', () => {
    for (const locale of ['en', 'zh-CN', 'zh-HK'] as const) {
      const md = renderMarkdownExport({ title: 'Skill', body: '<Skill />', locale })
      expect(md).not.toContain('<Skill')
      expect(sizeOf(md)).toBeGreaterThan(2048)
      expect(md).toContain('npx skills add longbridge/skills -g --skill longbridge-market-data')
      expect(md).toContain('https://open.longbridge.com/skill/longbridge-all.zip')
    }
    const en = renderMarkdownExport({ title: 'Skill', body: '<Skill />', locale: 'en' })
    expect(en.split('\n')[0]).toBe('# Skill')
    // 13 个 Skill 各一节，带示例提问
    expect(en.match(/^### /gm)!.length).toBeGreaterThanOrEqual(13)
    expect(en).toContain('### Market Data')
    expect(en).toContain('Example prompt: ')
    // 文案里的 HTML 链接转成 Markdown 链接
    expect(en).toContain('[screen stocks](https://longbridge.com/en/screener)')
    expect(en).not.toMatch(/<a\b/)
    const zhHK = renderMarkdownExport({ title: 'Skill', body: '<Skill />', locale: 'zh-HK' })
    expect(zhHK).toContain('即時行情數據')
  })

  it('Pricing 展开成免费项、套餐、功能对比表和常见问题，三种语言都超过 2 KB', () => {
    for (const locale of ['en', 'zh-CN', 'zh-HK'] as const) {
      const md = renderMarkdownExport({ title: 'Pricing', body: '<Pricing />', locale })
      expect(md).not.toContain('<Pricing')
      expect(sizeOf(md)).toBeGreaterThan(2048)
    }
    const en = renderMarkdownExport({ title: 'Pricing', body: '<Pricing />', locale: 'en' })
    expect(en).toContain('| | US LV1 (Free) | OPRA (Paid) | HK LV1 (Free (promo)) | HK LV2 (Paid) | CN LV1 (Free (promo)) |')
    // 「Basic APIs」所有档位都有；「Broker queue (HK)」只有 HK LV2
    expect(en).toContain('| Basic APIs | ✓ | ✓ | ✓ | ✓ | ✓ |')
    expect(en).toContain('| Broker queue (HK) | — | — | — | ✓ | — |')
    // 对比表单元格里的换行压成一行
    expect(en).toContain('| CN A-shares real-time (China mainland IP only; other regions: 15-min delay) |')
    expect(en).toContain('### Can I cancel anytime?')
  })

  it('Pricing 的付费套餐区块网页对美国用户隐藏，Markdown 不写套餐和开通说明，只留一句指向网页', () => {
    const links = { en: '/pricing', 'zh-CN': '/zh-CN/pricing', 'zh-HK': '/zh-HK/pricing' } as const
    for (const locale of ['en', 'zh-CN', 'zh-HK'] as const) {
      const md = renderMarkdownExport({ title: 'Pricing', body: '<Pricing />', locale })
      const copy = PRICING_COPY[locale]
      for (const plan of copy.plan.items) {
        expect(md).not.toContain(plan.name)
        expect(md).not.toContain(plan.tagline)
      }
      expect(md).not.toContain(`## ${copy.realtime.title}`)
      expect(md).toContain(`(https://open.longbridge.com${links[locale]})`)
    }
    expect(renderMarkdownExport({ title: 'Pricing', body: '<Pricing />', locale: 'zh-CN' })).toContain(
      '付费行情套餐请在 [网页]'
    )
  })

  it('SDK 页头组件去掉，带 description 时留下说明；代码块里的整页组件原样保留', () => {
    expect(renderMarkdownExport({ title: 'SDK', body: '<SDK />\n\nBody', locale: 'en' })).toBe('# SDK\n\nBody')
    expect(renderMarkdownExport({ body: '<SDK description="Multi-language SDKs" />', locale: 'en' })).toBe(
      'Multi-language SDKs'
    )
    const fenced = '```mdx\n<Skill />\n<Pricing />\n```'
    expect(renderMarkdownExport({ body: fenced, locale: 'en' })).toBe(fenced)
  })
})

describe('parseAttrs', () => {
  it('识别字符串、表达式、布尔和 Vue 绑定写法', () => {
    expect(parseAttrs(' module="quote" level={3} hideGo :title="false" go=\'X\'')).toEqual({
      module: 'quote',
      level: 3,
      hideGo: true,
      title: false,
      go: 'X',
    })
  })
})
