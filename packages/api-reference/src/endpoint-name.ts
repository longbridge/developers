/**
 * 接口在侧边栏、面包屑和标题（H1）里显示的名字。ApiReference.tsx 渲染页面和
 * openapi-markdown.ts 的 apiPageMeta（给静态页结构化数据用）共用，保证结构化数据里的
 * 名字和页面上看到的一致。
 */

// Drop a leading *read* verb from a GET endpoint name — the GET badge already
// says "read", so "Query Signals" → "Signals", "Get Signal Detail" → "Signal
// Detail", "获取自选股分组" → "自选股分组". Any other verb (Create / Submit /
// Cancel / Suspend / Replace / 删除 / 暂停 …) names the operation itself and is
// kept: several POST/PUT/DELETE endpoints share a resource noun ("Submit /
// Cancel / Suspend Grid Order"), and stripping their verbs would leave
// identical, ambiguous labels. Falls back to the original if stripping would
// leave nothing.
const READ_VERB_EN = /^(Query|List|Get|Fetch|Retrieve|Return|Show)\s+/i
const READ_VERB_ZH = /^(查询|查詢|获取|獲取|列出|返回|显示|顯示)/
// Move a leading market qualifier to a parenthetical suffix, so the topic reads
// first: "US Crypto Overview" → "Crypto Overview (US)", "美股加密货币概览" →
// "加密货币概览（美股）".
const MARKET_EN = /^(US|HK|SG|CN|A-Share)\s+(.+)$/
const MARKET_ZH = /^(美股|港股|A股|新加坡)(.+)$/
function marketToSuffix(name: string): string {
  const mEn = MARKET_EN.exec(name)
  if (mEn) return `${mEn[2]} (${mEn[1]})`
  const mZh = MARKET_ZH.exec(name)
  if (mZh) return `${mZh[2]}（${mZh[1]}）`
  return name
}
// Drop a "Push · " / "推送 · " prefix (the WS badge already marks it as push) and
// a redundant "Warrant" / "权证" prefix (already under the Warrants group).
function stripRedundantPrefix(name: string): string {
  return name
    .replace(/^(Push|推送|推播)\s*[·:]\s*/, '')
    .replace(/^(Warrant|权证|權證|轮证|輪證)\s*/, '')
}
export function stripLeadingVerb(name: string, method: string): string {
  const n = stripRedundantPrefix(name)
  if (method.toUpperCase() !== 'GET') return marketToSuffix(n)
  const re = /^[㐀-鿿]/.test(n) ? READ_VERB_ZH : READ_VERB_EN
  const stripped = n.replace(re, '').trim()
  return marketToSuffix(stripped.length > 0 ? stripped : n)
}
// WS command names keep their leading verb — Subscribe / Unsubscribe / 订阅 / 取消
// are the meaning, not noise — so only strip the push/warrant prefix + market.
export function wsLeafName(name: string): string {
  return marketToSuffix(stripRedundantPrefix(name))
}

