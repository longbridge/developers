/**
 * MCP 工具清单，构建时由 src/integrations/prebuild-mcp-tools.ts 写入 .data/mcp-tools.json
 * （网页组件 McpTools.tsx 读的是同一份）。单独成文件，是为了让 markdown-export.ts 保持纯函数、
 * 单测不依赖 .data/ 目录。
 */
import mcpToolsData from '../../.data/mcp-tools.json'
import type { McpToolsPayload } from './mcp-tools-markdown'

export const mcpTools = mcpToolsData as unknown as McpToolsPayload
