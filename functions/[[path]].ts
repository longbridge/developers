/**
 * Cloudflare Pages Function —— nginx 下线后接住静态文件表达不了的路由。
 *
 * 为什么不能全放 `_redirects`（Cloudflare 官方文档两条约束）：
 *   1.「Redirects are always followed, regardless of whether or not an asset
 *      matches the incoming request.」重定向优先于静态文件，`/en/*` 的通配会
 *      劫持真实存在的 /en/**.md 端点。
 *   2. 源不支持 hostname，也不能反代外部域名。而 install、SPA、登录页都**必须**
 *      按 hostname 分流到不同上游，terminal 三条又必须反代（见 TERMINAL_*）。
 *
 * 邀请码注入不在这里做——注入统一留在主站 nginx 的 sub_filter（主站不在本次下线
 * 范围内）。openapi 侧两条 install 路径按今天的形态各自对接主站：
 *   /skill/install.md  今天就是 301 → 保持 301
 *   /skill-install.md  今天是 200 + 注入 → 反向代理到主站，保持 200 + 注入
 * 两条都是零行为变化。
 *
 * 已实测：S4 把主站上游换成 Pages 后注入链路仍成立（TLS1.2 可用、SNI 已开、
 * Host 头正确、空 Accept-Encoding 不压缩、原文含 4 处锚点且未被预注入）。
 * 反向代理不会回环：主站回源取的是**斜杠**那条 pages.dev/skill/install.md，
 * 而 pages.dev 在站点表里不配 installMainSite，直出原文，链路终止。
 *
 * 路由与 nginx 逐条对齐的依据：websites-nginx 的 open.longbridge.com/_release.conf
 * 及其 include。详见方案 §15.4 / §15.9 / §15.11。
 */

interface Ctx {
  request: Request
  env: { CANARY_ALLOWED_IPS?: string }
  next: (input?: Request | string, init?: RequestInit) => Promise<Response>
}

/** 旧路径（兼容），真实流量里带邀请码：.../skill/install.md?invite-code=XXXXXX */
const LEGACY_INSTALL = /^\/(?:(en|zh-CN|zh-HK)\/)?skill\/install\.md$/
/** 新路径 */
const CURRENT_INSTALL = /^\/(?:(en|zh-CN|zh-HK)\/)?skill-install\.md$/

/** 带 locale 前缀的 llms 文件，nginx 一律回同一份根级产物（_llms.conf）。 */
const LOCALE_LLMS = /^\/(?:en|zh-CN|zh-HK)\/(llms(?:-full)?\.txt)$/

/**
 * 登录页（session 应用），与 nginx `_login-page-proxy-brand.conf` 同一条正则：
 * 大小写不敏感、只锚开头（`/loginx` 也会命中——照搬，不擅自收紧），排除
 * `/login/callback`。所有路径共用一份 index.html，locale 由页面脚本读地址栏；
 * 它引用的 JS/CSS 都是绝对 CDN 地址，所以只需转发这一个文件。
 */
const SESSION_PAGE = /^\/(?:(?:en|zh-HK|zh-CN)\/)?(?:login(?!\/callback)|password\/reset|tfa|binding)/i
const SESSION_INDEX = '/web/longbridge-com/apps/session/index.html'

/**
 * SPA 的 8 个前缀，与 nginx location 正则同源（_release.conf:40）。
 * 形态：`/{locale?}/{prefix}{/seg}*`，对应上游 `<origin>/{locale?/}{path}.html`。
 */
const SPA_PREFIXES = ['auth', 'sso', 'account', 'log-out', 'scope', 'oauth2', 'dashboard', 'connect']
const SPA_PAGE = new RegExp(`^/(?:(en|zh-CN|zh-HK)/)?((?:${SPA_PREFIXES.join('|')})(?:/[^/]+)*)/?$`)
/**
 * SPA 的 hash 资源命名空间（private 仓 vitepress 的 assetsDir）。
 *
 * 它**必须**留在 `public/_routes.json` 的 exclude 之外。看着像静态资源，但文件
 * 在另一个 Pages project 上，本站产物里没有 `_app/`——排除掉就直接 404，而且页面
 * 本身仍是 200，只是 JS/CSS 全丢，只看状态码发现不了（实测踩过）。
 */
const SPA_ASSETS = '/_app/'

/**
 * CLI 版本号与二进制。nginx 对这三条是**反代**不是跳转（_release.conf:53/100/116）：
 * `releases/latest` 返回一行版本号，旧版安装脚本用 `curl --silent` 不带 `-L` 取它，
 * 改成 302 会让这类脚本拿到空内容，所以保持 200。
 * 路径里写死 release：OSS 上只有 release 通道（github/canary/longbridge-terminal
 * 不存在，nginx canary 这几条本来就是 404），canary 环境借此也能真跑通。
 */
const TERMINAL_ORIGIN = 'https://assets.lbkrs.com'
const TERMINAL_ALIAS: Record<string, string> = {
  '/longbridge/longbridge-terminal/releases/latest': '/github/release/longbridge-terminal/latest',
  '/longbridge/longbridge-terminal/longbridge.json': '/github/release/longbridge-terminal/longbridge.json',
}
const TERMINAL_RAW_PREFIX = '/github/release/longbridge-terminal'

interface Site {
  /** SPA 所在的 Pages project（private 仓 developers-website-private 自建 Actions 发布） */
  spa: string
  /** 登录页所在资源站，即 nginx 对应 server 块挂 login 前设的 $upstream_host */
  session: string
  /** install 两条路径交给哪个主站；不填 = 直出本站原文 */
  installMainSite?: string
}

/**
 * 站点表：host → 该站点的全部上游。所有按 host 分流的规则只读这一张表，
 * 新增站点只加一行——这是安全相关决策，应当过 review。
 *
 * 用显式表而不是「去掉 open. 前缀」这类推导，因为两处实测反例：
 *  1. open.longportapp.com 的同一路径**直接服务原文**，既不跳也不注入。其 nginx
 *     注释原文：「与仓库路径对齐，不做 URL 迁移，无 invite-code 处理」。实测
 *     /skill/install.md → 200、/skill-install.md → 404、longportapp.com/skill-install.md
 *     → 302 去别处。推导规则会把它 301 到错地址，是回归。
 *  2. 测试域名 open-canary.longbridge.xyz 不以 `open.` 开头，前缀规则匹配不到，
 *     会在「以为验过了」的情况下静默失效。
 *
 * pages.dev 入口不配 installMainSite：主站将来从这类地址回源取未注入原文，
 * 这里若也跳转就会回环。它保留 SPA 与登录页，好在绑正式域名之前完整验证。
 * open.longbridge.cn 走阿里云 CDN 轨、不经过本 Function，故不列入。
 */
const SITES: Record<string, Site> = {
  'open.longbridge.com': {
    spa: 'https://developers-website-private.pages.dev',
    session: 'https://assets.wbrks.com',
    installMainSite: 'longbridge.com',
  },
  'open-canary.longbridge.xyz': {
    spa: 'https://developers-website-private-canary.pages.dev',
    session: 'https://assets-staging.wbrks.com',
    installMainSite: 'longbridge.xyz',
  },
  // 生产 project 自己的入口：切 DNS 之前用它完整验证 SPA 与登录页（方案 P4）
  'longbridge-developers.pages.dev': {
    spa: 'https://developers-website-private.pages.dev',
    session: 'https://assets.wbrks.com',
  },
  'longbridge-developers-canary.pages.dev': {
    spa: 'https://developers-website-private-canary.pages.dev',
    session: 'https://assets-staging.wbrks.com',
  },
}

/**
 * 只对内网开放的站点。允许的来源 IP 放在 Pages 加密变量 CANARY_ALLOWED_IPS 里
 * （逗号或换行分隔；IPv4 写单个地址或 CIDR，IPv6 只认完整地址）。本仓库公开，
 * 名单不能写进代码。变量缺失时名单为空，一律 403。
 *
 * 安全要求测试域名不对公网开放。测试域名的 DNS 在 Route 53，不是 Cloudflare zone，
 * WAF / IP Access Rules / Zero Trust Access 都挂不上，只能在 Function 里拦。
 * 静态资源（_routes.json 的 exclude）不进 Function，canary 流水线部署前会把 exclude 清空。
 */
const IP_ALLOWLIST_HOSTS = new Set(['open-canary.longbridge.xyz', 'longbridge-developers-canary.pages.dev'])

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.')
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return null
  return parts.reduce((n, p) => n * 256 + Number(p), 0)
}

function ipAllowed(ip: string, rules: string[]): boolean {
  const n = ipv4ToInt(ip)
  return rules.some((rule) => {
    if (n === null) return rule === ip
    const [base, bits = '32'] = rule.split('/')
    const b = ipv4ToInt(base)
    if (b === null) return false
    const mask = Number(bits) === 0 ? 0 : (0xffffffff << (32 - Number(bits))) >>> 0
    return ((n & mask) >>> 0) === ((b & mask) >>> 0)
  })
}

/**
 * 已下线页面 → 现存的最接近页面。本站唯一一条**不是**照搬 nginx 的规则。
 *
 * 美股账户与交易内容下线后这些旧地址直接 404。它们进过 llms.txt，被 AI 工具与
 * 搜索引擎抓走过，光 404 会让拿着旧地址的 agent 不知道该改用什么，所以逐条 301
 * 到现存的同类页面，而不是留给 404 页。
 *
 * 键 = 去掉 locale 前缀与 `.md` 后缀后的路径，值同形态；locale 前缀与 `.md`
 * 后缀由 resolveGone() 原样搬到目标上，三语页面与各自的 markdown 孪生地址
 * （AI 抓的就是这一份）共用这一张表。
 *
 * 为什么放 Function 不放 `_redirects`：三语 × 页面/`.md` 共 114 条，写成静态表
 * 要逐条展开；而且目标要跟着来源的 locale 走，`_redirects` 的 splat 表达不了。
 */
const GONE_PAGES: Record<string, string> = {
  // 美股账户资产 → 通用资产接口
  '/docs/trade/asset/us_asset_overview': '/docs/trade/asset/account',
  '/docs/trade/asset/us_cash_and_buy_power': '/docs/trade/asset/account',
  '/docs/trade/asset/us_available_holding': '/docs/trade/asset/stock',
  '/docs/trade/asset/us_transaction_history': '/docs/trade/asset/cashflow',
  '/docs/trade/asset/us_exchange_rates': '/docs/account/portfolio/exchange-rates',
  '/docs/trade/asset/us_realized_pl': '/docs/account/portfolio/profit-analysis-summary',
  // 美股账户订单 → 通用订单接口
  '/docs/trade/order/us_query_orders': '/docs/trade/order/history_orders',
  '/docs/trade/order/us_order_detail': '/docs/trade/order/order_detail',
  // 美股加密货币行情 → 通用行情 (WebSocket 拉取)
  '/docs/quote/stocks/us_crypto_overview': '/docs/quote/pull/quote',
  // 美股基本面 → 通用基本面接口
  '/docs/fundamental/fundamental/us_company_overview': '/docs/fundamental/fundamental/company-profile',
  '/docs/fundamental/fundamental/us_valuation_overview': '/docs/fundamental/fundamental/valuations',
  '/docs/fundamental/fundamental/us_financial_overview': '/docs/fundamental/fundamental/financial-report',
  '/docs/fundamental/fundamental/us_financial_statement': '/docs/fundamental/fundamental/financial-report',
  '/docs/fundamental/fundamental/us_key_financial_metrics':
    '/docs/fundamental/fundamental/financial-report-snapshot',
  '/docs/fundamental/fundamental/us_analyst_consensus': '/docs/fundamental/fundamental/consensus',
  '/docs/fundamental/fundamental/us_etf_dividend_info': '/docs/fundamental/fundamental/dividends',
  '/docs/fundamental/fundamental/us_company_dividends': '/docs/fundamental/fundamental/dividends',
  '/docs/fundamental/fundamental/us_etf_files': '/docs/fundamental/fundamental/company-profile',
  // 美股专属 CLI 子命令
  '/docs/cli/fundamentals/etf-docs': '/docs/cli/fundamentals/financial-report',
  // API Reference 孪生页（按 operationId 寻址，目标取同类接口）
  '/docs/api/us_asset_overview': '/docs/api/account_balance',
  '/docs/api/us_cash_and_buy_power': '/docs/api/account_balance',
  '/docs/api/us_available_holding': '/docs/api/stock_positions',
  '/docs/api/us_transaction_history': '/docs/api/cash_flow',
  '/docs/api/us_exchange_rates': '/docs/api/exchange_rate',
  '/docs/api/us_realized_pl': '/docs/api/profit_analysis_summary',
  '/docs/api/us_query_orders': '/docs/api/history_orders',
  '/docs/api/us_order_detail': '/docs/api/order_detail',
  // 通用行情没有 REST 端点，落到 WebSocket 行情命令
  '/docs/api/us_crypto_overview': '/docs/api/ws-quote',
  '/docs/api/us_company_overview': '/docs/api/company_profile',
  '/docs/api/us_valuation_overview': '/docs/api/valuation',
  '/docs/api/us_financial_overview': '/docs/api/financial_report',
  '/docs/api/us_financial_statement': '/docs/api/financial_report',
  '/docs/api/us_key_financial_metrics': '/docs/api/financial_report_snapshot',
  '/docs/api/us_analyst_consensus': '/docs/api/consensus',
  '/docs/api/us_etf_dividend_info': '/docs/api/dividends',
  '/docs/api/us_company_dividends': '/docs/api/dividends',
  '/docs/api/us_etf_files': '/docs/api/company_profile',
  // 文档重组后的旧地址：#383 把接入说明、刷新 Token、错误码并进 API Reference
  // （openapi.yaml 的 x-pages）；#1001 把市场类接口拆到 market 类目下。
  // API Reference 靠 ?page= 切换视图，不带 query 落在 Overview：接入说明、刷新 Token
  // 并进了 authentication，错误码是 error-codes（站内链接都用这个地址）。
  // 目标里的 query 怎么处理见 resolveGone()。
  '/docs/how-to-access-api': '/docs/api?page=authentication',
  '/docs/refresh-token-api': '/docs/api?page=authentication',
  '/docs/error-codes': '/docs/api?page=error-codes',
  '/docs/quote/pull/trade-session': '/docs/market/trade-session',
  '/docs/quote/pull/trade-day': '/docs/market/trade-days',
  '/docs/quote/pull/market_temperature': '/docs/market/market-temperature',
  '/docs/quote/pull/history_market_temperature': '/docs/market/history-market-temperature',
  '/docs/fundamental/market/market-status': '/docs/market/market-status',
  '/docs/fundamental/market/unusual-items': '/docs/market/unusual-items',
  '/docs/fundamental/calendar/dividend-calendar': '/docs/market/calendar/dividend-calendar',
  '/docs/fundamental/calendar/earnings-calendar': '/docs/market/calendar/earnings-calendar',
  '/docs/fundamental/calendar/ipo-calendar': '/docs/market/calendar/ipo-calendar',
  '/docs/fundamental/calendar/macro-calendar': '/docs/market/calendar/macro-calendar',
  '/docs/fundamental/calendar/meeting-calendar': '/docs/market/calendar/meeting-calendar',
  '/docs/fundamental/calendar/merge-calendar': '/docs/market/calendar/merge-calendar',
  '/docs/fundamental/calendar/split-calendar': '/docs/market/calendar/split-calendar',
  // 资讯分类目录没有落地页，sitemap 里只有它下面的 news 页
  '/docs/content/news': '/docs/content/news/news',
}

/**
 * 旧地址 → 目标地址，保留来源的 locale 前缀与 `.md` 后缀；不是已下线页面返回 null。
 *
 * en 前缀直接丢掉：en 是 root locale，规则⑥本来就会把 /en 收敛到根，带着它跳会
 * 变成 301 → 302 两跳。
 *
 * 目标可以自带 query（如 `/docs/api?page=error-codes`）：
 *  - 页面请求：目标 query 在前、来源 query 接在后面，
 *    `/docs/error-codes?x=1` → `/docs/api?page=error-codes&x=1`；
 *  - `.md` 请求：`.md` 加在路径上，目标 query 丢掉。`?page=` 只是前端切换视图用的，
 *    markdown 孪生（如 `/docs/api.md`）本身就是整份原文、已含该视图的内容，
 *    所以 `/docs/error-codes.md` → `/docs/api.md`，不会变成 `?page=error-codes.md`。
 *  来源 query 两种情况都原样保留。
 */
function resolveGone(path: string, search: string): string | null {
  const m = /^\/(en|zh-CN|zh-HK)(\/.*)$/.exec(path)
  const bare = m ? m[2] : path
  const isMd = bare.endsWith('.md')
  const target = GONE_PAGES[isMd ? bare.slice(0, -'.md'.length) : bare]
  if (!target) return null
  const prefix = m && m[1] !== 'en' ? `/${m[1]}` : ''
  const [targetPath, targetQuery = ''] = target.split('?')
  if (isMd) return `${prefix}${targetPath}.md${search}`
  const query = [targetQuery, search.slice(1)].filter(Boolean).join('&')
  return `${prefix}${targetPath}${query ? `?${query}` : ''}`
}

/**
 * nginx 的 `/docs` 与 `/sdk` location（大小写不敏感、只锚开头，照搬）。用于：
 *  - Markdown 内容协商只在 `/docs` 下生效（_release.conf:88-97）
 *  - 这两类页面不加 X-Frame-Options（nginx 只在 `location /` 里加）
 */
const DOCS_PAGE = /^\/(?:(?:en|zh-HK|zh-CN)\/)?docs/i
const DOCS_OR_SDK = /^\/(?:(?:en|zh-HK|zh-CN)\/)?(?:docs|sdk)/i
/** `_llms.conf` 把 `/{locale}/docs/**.md` 当文档原文直出，排在 /en 收敛之前。 */
const LOCALE_DOCS_MD = /^\/(?:en|zh-HK|zh-CN)\/docs.*\.md$/i

/**
 * 反代到纯静态上游。`tag` 决定降级头的名字（`x-<tag>-degraded`）。
 *
 * 上游都是纯静态站，5xx 只会来自基础设施而非业务。实测：project 尚未创建时
 * pages.dev **返回** 530（创建后传播期间是 522）而不是抛错，只靠 catch 兜不住，
 * 会把 Cloudflare 内部码原样透给客户端且不打降级标记。故按状态码再判一次。
 *
 * 其余原样透传：上游 404 就是 404。nginx SPA 那条 error_page 404 → index.html 的
 * 兜底是死代码（_common.conf 没有 proxy_intercept_errors，实测 /oauth2/authorize
 * 线上就是 404），这里不实现，保持状态码语义不变。
 *
 * 不转发 query：上游是纯静态，query 对它无意义；页面脚本读的是浏览器地址栏的
 * search，不转发可避免每个 ?code= / ?redirect_to= 在边缘各占一份缓存。
 */
async function forward(target: string, request: Request, tag: string): Promise<Response> {
  const degraded = (reason: string) =>
    new Response(`${tag} origin error`, {
      status: 502,
      headers: { 'content-type': 'text/plain; charset=utf-8', [`x-${tag}-degraded`]: reason },
    })
  try {
    const res = await fetch(target, { headers: { accept: request.headers.get('accept') ?? '*/*' } })
    if (res.status >= 500) return degraded(`origin-${res.status}`)
    return new Response(res.body, res)
  } catch {
    return degraded('origin-unreachable')
  }
}

export const onRequest = async ({ request, env, next }: Ctx): Promise<Response> => {
  const url = new URL(request.url)
  const host = (request.headers.get('host') ?? url.hostname).split(':')[0].toLowerCase()
  const path = url.pathname
  const site = SITES[host]
  const mainSite = site?.installMainSite

  // ⓪ 内网站点的来源 IP 校验，排在所有规则之前
  const allowlist = (env.CANARY_ALLOWED_IPS ?? '').split(/[\s,]+/).filter(Boolean)
  if (IP_ALLOWLIST_HOSTS.has(host) && !ipAllowed(request.headers.get('cf-connecting-ip') ?? '', allowlist)) {
    return new Response('Forbidden', {
      status: 403,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    })
  }

  // 规则顺序照搬 nginx：正则 location 按书写顺序取第一个命中（_release.conf），
  // `^~` 前缀优先于全部正则。顺序一变，/en/xxx、末尾斜杠这类路径的结果就会不同。

  // ① 登录页（_release.conf:18，最先 include）
  if (site && SESSION_PAGE.test(path)) return forward(`${site.session}${SESSION_INDEX}`, request, 'session')

  // ② 带 locale 的 llms 文件 → 根级那份（_llms.conf，第二个 include）
  const llms = LOCALE_LLMS.exec(path)
  if (llms) return next(new Request(new URL(`/${llms[1]}`, url), request))

  // ③ CLI 版本号与二进制 → 反代 OSS。`^~ /github/release/...` 优先于所有正则；
  //    /longbridge/longbridge-terminal/* 是普通前缀，但没有正则会命中这几个精确路径。
  const terminal = TERMINAL_ALIAS[path] ?? (path.startsWith(TERMINAL_RAW_PREFIX) ? path : null)
  if (terminal) return forward(`${TERMINAL_ORIGIN}${terminal}`, request, 'terminal')

  // ④ 末尾斜杠 → 302 去掉（_release.conf:27）。nginx 的 return 会丢 query，这里保留：
  //    丢掉会让 /dashboard/?code=... 这类回跳参数消失，属于修 bug 而非改语义。
  if (path.length > 1 && path.endsWith('/')) {
    return Response.redirect(new URL(path.replace(/\/+$/, '') + url.search, url).toString(), 302)
  }

  // ⑤ 已下线页面 → 301 到现存的同类页面。排在 /en 收敛之前，让 /en/docs/... 一步
  //    到位；排在末尾斜杠之后，让 .../us_asset_overview/ 先规范化再查表。
  const gone = resolveGone(path, url.search)
  if (gone) return Response.redirect(new URL(gone, url).toString(), 301)

  // ⑥ /en 前缀收敛（_release.conf:31）。站点域名上只放行 `_llms.conf` 已接管的
  //    /en/docs/**.md，与 nginx 一致：/en/skill-install.md 等先 302 掉前缀。
  //    不把 install 交给主站的入口（pages.dev，即 installMainSite 为空）放行全部
  //    .md：主站将来会从这类地址回源取 /en/skill/install.md 原文，那里跳转就断了。
  //    /en/sitemap.xml 是英文 sitemap 的约定地址（nginx 同样排在 /en 跳转之前放行）。
  if (path.startsWith('/en/')) {
    const keep =
      LOCALE_DOCS_MD.test(path) || path === '/en/sitemap.xml' || (!mainSite && path.endsWith('.md'))
    if (!keep) return Response.redirect(new URL(path.slice('/en'.length) + url.search, url).toString(), 302)
  }

  // ⑦ SPA：8 个前缀的页面与 /_app/* 资源转发到 private 仓的 Pages project。
  if (site) {
    const page = SPA_PAGE.exec(path)
    const target = page
      ? `${site.spa}/${page[1] ? `${page[1]}/` : ''}${page[2]}.html`
      : path.startsWith(SPA_ASSETS)
        ? `${site.spa}${path}`
        : null
    if (target) return forward(target, request, 'spa')
  }

  // ⑧ 旧路径 → 301 到主站。必须保留 query——邀请码靠它传到主站的 sub_filter。
  const legacy = mainSite ? LEGACY_INSTALL.exec(path) : null
  if (legacy) {
    const prefix = legacy[1] ? `${legacy[1]}/` : ''
    return Response.redirect(`https://${mainSite}/${prefix}skill-install.md${url.search}`, 301)
  }

  // ⑨ 新路径 → 反向代理到主站，由主站注入后原样返回（保持 200 + 注入）。
  const current = mainSite ? CURRENT_INSTALL.exec(path) : null
  if (current) {
    const prefix = current[1] ? `${current[1]}/` : ''
    const upstream = `https://${mainSite}/${prefix}skill-install.md${url.search}`
    try {
      const res = await fetch(upstream, {
        // identity：sub_filter 遇压缩体会失效，主站对它自己的上游也做了同样处理
        headers: {
          'accept-encoding': 'identity',
          accept: request.headers.get('accept') ?? 'text/markdown,*/*',
          'user-agent': request.headers.get('user-agent') ?? 'longbridge-openapi-pages',
        },
        redirect: 'follow',
      })
      if (res.ok) {
        // 只透传 content-type。主站会下发阿里云 WAF 的 acw_tc cookie，
        // 不能让它落到本域；注入结果因邀请码而异，也绝不能进任何共享缓存。
        return new Response(res.body, {
          status: res.status,
          headers: {
            'content-type': res.headers.get('content-type') ?? 'text/markdown; charset=utf-8',
            'cache-control': 'no-store',
          },
        })
      }
    } catch {
      // 落到下面的降级分支
    }
    // 主站不可用时降级为本站原文：内容仍然正确，只是没有邀请码注入。
    const fallback = await next(new Request(new URL(`/${prefix}skill/install.md`, url), request))
    const headers = new Headers(fallback.headers)
    headers.set('x-install-md-degraded', 'main-site-unreachable')
    headers.set('cache-control', 'no-store')
    return new Response(fallback.body, { status: fallback.status, headers })
  }

  // ⑩ /docs 的 Markdown 内容协商（_release.conf:91）：Accept 含 text/markdown 时返回
  //    同路径的 .md 原文。AI 工具靠它拿干净文本。.md 路径本身在 nginx 里先被
  //    `\.md$` 接走，不进这里。
  const isDocs = DOCS_PAGE.test(path)
  if (isDocs && !path.endsWith('.md') && /text\/markdown/i.test(request.headers.get('accept') ?? '')) {
    const md = await next(new Request(new URL(`${path}.md${url.search}`, url), request))
    const res = new Response(md.body, md)
    res.headers.append('vary', 'Accept')
    return res
  }

  const res = await next()
  // ⑪ X-Frame-Options：nginx 只在 `location /` 里加（_release.conf:123），即除了
  //    /docs、/sdk、.md、.zip、robots.txt 之外的页面。照搬范围，不擅自扩大——
  //    扩大到文档页可能弄坏未知的 iframe 嵌入方。
  if (!DOCS_OR_SDK.test(path) && !/\.(?:md|zip)$/i.test(path) && path !== '/robots.txt') {
    const guarded = new Response(res.body, res)
    guarded.headers.set('x-frame-options', 'SAMEORIGIN')
    return guarded
  }
  if (isDocs) {
    const varied = new Response(res.body, res)
    varied.headers.append('vary', 'Accept')
    return varied
  }
  return res
}
