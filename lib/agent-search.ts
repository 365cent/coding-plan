import {
  type Plan,
  effectiveToolCount,
  lowestFirstMonthInPlan,
  planComparableMonthlyPrice,
  planRequestsPerYuan,
  plans,
  purchasableRegularTiers,
} from "@/lib/plans-data"
import { sortPlansDefault } from "@/lib/plan-default-sort"
import { PING_ENDPOINTS, PING_ENDPOINTS_BY_PLAN_ID, PING_FAQS } from "@/lib/ping-endpoints"
import { faqItems } from "@/components/faq-section"
import { SiteOrigin } from "@/lib/site-origin"

export const AgentSearchInstructions =
  "Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown."

export const AgentSearchEndpointTemplate = `${SiteOrigin}/.well-known/search?q={query}`

export const DEFAULT_SEARCH_LIMIT = 10
export const MAX_SEARCH_LIMIT = 25

type SearchDocument = {
  path: string
  title: string
  url: string
  keywords: string
  body: string
  markdown: string
  /** Plan id when this document represents a coding plan. */
  planId?: string
  /** Homepage default rank index for plans (0 = top); undefined for non-plan docs. */
  planRank?: number
  /** Comparable monthly price for price/value intent tie-breaking. */
  monthlyPrice?: number
  /** Estimated requests per CNY for value intent tie-breaking. */
  requestsPerYuan?: number
}

export type AgentSearchResult = {
  path: string
  title: string
  url: string
  score: number
  markdown: string
}

type IndexedDocument = {
  doc: SearchDocument
  titleTf: Map<string, number>
  keywordTf: Map<string, number>
  bodyTf: Map<string, number>
  bodyLen: number
  normalizedText: string
  normalizedTitle: string
}

const ENGLISH_STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "was",
  "were",
  "be",
  "to",
  "of",
  "in",
  "on",
  "at",
  "for",
  "with",
  "by",
  "from",
  "as",
  "or",
  "and",
  "not",
  "this",
  "that",
  "it",
  "what",
  "which",
  "who",
  "how",
  "do",
  "does",
  "can",
  "i",
  "me",
  "my",
  "about",
])

const CJK_STOPWORDS = new Set([
  "的",
  "了",
  "吗",
  "呢",
  "啊",
  "吧",
  "是",
  "在",
  "和",
  "与",
  "或",
  "请",
  "问",
  "一",
  "下",
  "我",
  "你",
  "这",
  "那",
  "也",
  "都",
  "就",
])

/** Bilingual domain aliases so English and Chinese queries match equally well. */
const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["alibaba", "aliyun", "bailian", "qwen", "tongyi", "阿里云", "百炼", "通义千问"],
  ["bytedance", "volcengine", "volces", "ark", "doubao", "byteplus", "字节", "字节跳动", "火山方舟", "豆包"],
  ["tencent", "hunyuan", "hy", "腾讯云", "混元"],
  ["zhipu", "bigmodel", "zai", "glm", "智谱", "智谱华章"],
  ["moonshot", "kimi", "月之暗面"],
  ["stepfun", "step", "阶跃星辰", "阶跃"],
  ["minimax", "minimaxi", "稀宇"],
  ["baidu", "qianfan", "ernie", "百度", "千帆"],
  ["jd", "jdcloud", "joybuilder", "京东", "京东云"],
  ["xiaomi", "mimo", "小米"],
  ["huawei", "codearts", "华为", "华为云", "码道"],
  ["unity", "tuanjie", "codely", "团结", "团结引擎"],
  ["xfyun", "iflytek", "astron", "科大讯飞", "讯飞", "星辰"],
  ["ctyun", "telecom", "天翼云", "中国电信", "电信"],
  ["cucloud", "unicom", "yuanjing", "联通云", "元景"],
  ["moore", "moorethreads", "mthreads", "摩尔线程"],
  ["scnet", "sugon", "中科曙光", "超算互联网"],
  ["infini", "无问芯穹"],
  ["ucloud", "compshare", "优刻得", "优云智算"],
  ["cheap", "cheapest", "budget", "affordable", "value", "cost", "price", "pricing", "便宜", "性价比", "划算", "价格", "首月"],
  ["promo", "discount", "offer", "trial", "优惠", "首月", "折扣", "新人"],
  ["ping", "latency", "speed", "endpoint", "endpoints", "url", "baseurl", "测速", "延迟", "接口", "地址"],
  ["limit", "limits", "quota", "quotas", "ratelimit", "限额", "配额", "额度", "5小时"],
  ["monthly", "month", "月付", "包月"],
  ["quarterly", "quarter", "季付", "季度"],
  ["yearly", "annual", "year", "年付", "包年"],
  ["token", "tokens", "计费"],
  ["prompt", "prompts", "对话", "请求次数"],
  ["faq", "question", "questions", "常见问题"],
]

const ALIAS_LOOKUP: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>()
  for (const group of SYNONYM_GROUPS) {
    for (const term of group) {
      const existing = map.get(term) ?? []
      for (const peer of group) {
        if (peer !== term && !existing.includes(peer)) {
          existing.push(peer)
        }
      }
      map.set(term, existing)
    }
  }
  return map
})()

const VALUE_INTENT_PATTERN =
  /便宜|性价比|划算|排行|排名|推荐|最值|省钱|cheap|cheapest|value|best|budget|affordable|ranking|top/i

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[_/\\|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Extract weighted lexical tokens supporting both Latin/alphanumeric terms and CJK bigrams/unigrams. */
function tokenizeWeighted(text: string): Map<string, number> {
  const weights = new Map<string, number>()
  const normalized = normalizeText(text)
  if (!normalized) return weights

  const add = (token: string, weight: number) => {
    if (!token) return
    weights.set(token, (weights.get(token) ?? 0) + weight)
  }

  // 1. Latin / numeric tokens (e.g., "claude", "glm-5.3", "qwen3.5-plus", "5h")
  const latinMatches = normalized.match(/[a-z0-9]+(?:[.-][a-z0-9]+)*/g) ?? []
  for (const raw of latinMatches) {
    if (ENGLISH_STOPWORDS.has(raw)) continue
    add(raw, 1)

    // Split hyphenated/dotted tokens (e.g., "glm-5.3" -> "glm", "5.3", "glm5.3")
    if (raw.includes("-") || raw.includes(".")) {
      const compact = raw.replace(/[-.]/g, "")
      if (compact.length >= 2 && compact !== raw) add(compact, 0.7)
      for (const part of raw.split(/[-.]+/)) {
        if (part.length >= 2 && !ENGLISH_STOPWORDS.has(part)) {
          add(part, 0.75)
        }
      }
    }

    // Split alpha+digit boundary (e.g., "qwen3" -> "qwen", "glm5" -> "glm")
    const alphaPrefix = /^([a-z]{2,})\d/.exec(raw)?.[1]
    if (alphaPrefix && !ENGLISH_STOPWORDS.has(alphaPrefix)) {
      add(alphaPrefix, 0.75)
    }
  }

  // 2. CJK runs -> overlapping bigrams (high precision) + unigrams (recall)
  const cjkRuns = normalized.match(/[\u4e00-\u9fff]+/g) ?? []
  for (const run of cjkRuns) {
    if (run.length === 1) {
      if (!CJK_STOPWORDS.has(run)) add(run, 0.6)
      continue
    }
    for (let i = 0; i < run.length; i++) {
      const ch = run[i]
      if (!CJK_STOPWORDS.has(ch)) {
        add(ch, 0.3)
      }
      if (i + 1 < run.length) {
        const bigram = run.slice(i, i + 2)
        if (!CJK_STOPWORDS.has(bigram[0]) || !CJK_STOPWORDS.has(bigram[1])) {
          add(bigram, 1)
        }
      }
    }
    if (run.length >= 3 && run.length <= 6) {
      add(run, 1.1)
    }
  }

  return weights
}

function buildPlanDocument(plan: Plan, planRank: number): SearchDocument {
  const minMonthly = planComparableMonthlyPrice(plan)
  const firstMonth = lowestFirstMonthInPlan(plan)
  const reqPerYuan = planRequestsPerYuan(plan)
  const endpoints = PING_ENDPOINTS_BY_PLAN_ID.get(plan.id) ?? []
  const tiers = purchasableRegularTiers(plan)
  const url = `${SiteOrigin}/?q=${encodeURIComponent(plan.product)}`
  const title = `${plan.product} (${plan.company})`

  const lines: string[] = [
    `# ${title}`,
    `Source: ${url}`,
    `Official: ${plan.links.official}`,
    `- **ID**: \`${plan.id}\``,
    `- **Category**: ${plan.category}`,
    `- **Billing Unit**: ${plan.billingUnit}`,
    `- **Entry Regular Monthly Price**: ${minMonthly !== undefined ? `¥${minMonthly}/月` : "按量/免费"}`,
    ...(firstMonth !== undefined ? [`- **Lowest First-Month Promo**: ¥${firstMonth}`] : []),
    ...(plan.quarterlyPrice !== undefined ? [`- **Entry Quarterly Price**: ¥${plan.quarterlyPrice}/季`] : []),
    ...(plan.yearlyPrice !== undefined ? [`- **Entry Yearly Price**: ¥${plan.yearlyPrice}/年`] : []),
    ...(reqPerYuan !== undefined
      ? [`- **Estimated Requests per CNY**: ${Math.round(reqPerYuan * 10) / 10} 次/元`]
      : []),
    `- **Supported Models (${plan.models.length})**: ${plan.models.join(", ")}`,
    `- **Supported Tools (${effectiveToolCount(plan)})**: ${plan.tools.join(", ")}`,
    ...(plan.tags.length ? [`- **Tags**: ${plan.tags.join(", ")}`] : []),
    ...(endpoints.length
      ? [`- **API Endpoints**: ${endpoints.map((ep) => `${ep.provider} (${ep.region}): ${ep.url}`).join("; ")}`]
      : []),
    ...(plan.notice ? [`- **Notice**: ${plan.notice}`] : []),
    "",
    "| 档位 | 刊例价 | 首月/次月优惠 | 5小时限额 | 周限额 | 月限额 | 说明 |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ]

  for (const t of tiers) {
    const promo =
      [
        t.firstMonthPrice !== undefined ? `首月¥${t.firstMonthPrice}` : "",
        t.secondMonthPrice !== undefined ? `次月¥${t.secondMonthPrice}` : "",
      ]
        .filter(Boolean)
        .join(" / ") || "—"
    lines.push(
      `| ${t.name} | ¥${t.price}/${t.period} | ${promo} | ${t.limit5h} | ${t.limitWeek ?? "—"} | ${t.limitMonth ?? "—"} | ${(t.notes ?? "—").replace(/\|/g, "/")} |`,
    )
  }

  const keywords = [
    plan.id,
    plan.company,
    plan.product,
    plan.category,
    plan.billingUnit,
    ...plan.models,
    ...plan.tools,
    ...plan.tags,
    ...endpoints.map((ep) => `${ep.provider} ${ep.url}`),
  ].join(" ")

  const body = [
    plan.notice ?? "",
    ...tiers.map((t) => `${t.name} ${t.price} ${t.period} ${t.limit5h} ${t.limitWeek ?? ""} ${t.limitMonth ?? ""} ${t.notes ?? ""}`),
  ].join(" ")

  return {
    path: `plans/${plan.id}.md`,
    title,
    url,
    keywords,
    body,
    markdown: lines.join("\n"),
    planId: plan.id,
    planRank,
    monthlyPrice: minMonthly,
    requestsPerYuan: reqPerYuan,
  }
}

const PING_ENDPOINTS_DOC_PATH = "ping/endpoints.md"
const INTERNATIONAL_INTENT_PATTERN = /海外|国际|international|overseas|global|亚太|欧洲|sgp|ams|byteplus/i
const DOMESTIC_INTENT_PATTERN = /国内|大陆|domestic|华北|北京/i
const GENERIC_ENDPOINT_TERMS = new Set([
  "plan",
  "coding",
  "token",
  "agent",
  "code",
  "go",
  "ai",
  "api",
  "pro",
  "ping",
  "latency",
  "endpoint",
  "endpoints",
  "url",
  "baseurl",
  "http",
  "https",
  "v1",
  "v2",
  "v3",
  "v4",
  "com",
  "cn",
  "io",
  "net",
  "测速",
  "延迟",
  "接口",
  "地址",
  "官方",
  "端点",
  "列表",
  "模型",
  "套餐",
])

function renderPingEndpointsMarkdown(endpoints: readonly (typeof PING_ENDPOINTS)[number][]): string {
  const isFiltered = endpoints.length < PING_ENDPOINTS.length
  const heading = isFiltered
    ? `# AI Coding Plan API 测速与官方接口列表（匹配 ${endpoints.length} / ${PING_ENDPOINTS.length} 个端点）`
    : `# AI Coding Plan API 测速与官方接口列表 (${PING_ENDPOINTS.length} 个端点)`

  const endpointTable = endpoints
    .map(
      (ep) =>
        `| ${ep.provider} | ${ep.product} | ${ep.region === "domestic" ? "国内" : "海外"} | \`${ep.url}\` |`,
    )
    .join("\n")

  return [
    heading,
    `Source: ${SiteOrigin}/ping`,
    "",
    "基于浏览器 HTTP 请求时延测量各平台官方 Coding Plan API 接口延迟，展示平均延迟、最快响应、抖动与连通率（结果反映网络连通性与初步响应时间，不代表模型实际生成速度）。",
    "",
    "| 服务商 | 套餐 | 区域 | API Base URL |",
    "| --- | --- | --- | --- |",
    endpointTable,
  ].join("\n")
}

function selectMatchingPingEndpoints(
  query: string,
  queryTokens: Map<string, number>,
  matchedPlanIds: ReadonlySet<string>,
): readonly (typeof PING_ENDPOINTS)[number][] {
  const normalizedQuery = normalizeText(query)
  const specificQueryTokens = Array.from(queryTokens.keys()).filter(
    (t) => t.length >= 2 && !GENERIC_ENDPOINT_TERMS.has(t),
  )

  const directMatches = PING_ENDPOINTS.filter((ep) => {
    let hostname = ""
    try {
      hostname = new URL(ep.url).hostname.toLowerCase()
    } catch {
      hostname = ep.url.toLowerCase()
    }

    if (normalizedQuery.length >= 3 && hostname.includes(normalizedQuery)) {
      return true
    }

    const identity = normalizeText(
      `${ep.planId} ${ep.provider} ${ep.company} ${ep.product} ${ep.regionLabel ?? ""} ${hostname}`,
    )
    const identityTokens = tokenizeWeighted(identity)
    for (const token of specificQueryTokens) {
      if (identityTokens.has(token)) {
        return true
      }
    }
    return false
  })

  const asksInternational = INTERNATIONAL_INTENT_PATTERN.test(query)
  const asksDomestic = DOMESTIC_INTENT_PATTERN.test(query)

  const applyRegionFilter = (list: readonly (typeof PING_ENDPOINTS)[number][]) => {
    if (asksInternational && !asksDomestic) {
      const subset = list.filter((ep) => ep.region === "international")
      if (subset.length > 0) return subset
    } else if (asksDomestic && !asksInternational) {
      const subset = list.filter((ep) => ep.region === "domestic")
      if (subset.length > 0) return subset
    }
    return list
  }

  if (matchedPlanIds.size > 0) {
    const directIds = new Set(directMatches.map((ep) => ep.id))
    const combined = PING_ENDPOINTS.filter(
      (ep) => matchedPlanIds.has(ep.planId) || directIds.has(ep.id),
    )
    if (combined.length > 0) {
      return applyRegionFilter(combined)
    }
  }

  if (directMatches.length > 0 && directMatches.length < PING_ENDPOINTS.length) {
    return applyRegionFilter(directMatches)
  }

  return applyRegionFilter(PING_ENDPOINTS)
}

function buildStaticDocuments(): SearchDocument[] {
  const orderedPlans = sortPlansDefault(plans)
  const docs: SearchDocument[] = orderedPlans.map((plan, idx) => buildPlanDocument(plan, idx))

  // 1. Site Overview & Cross-Platform Normalization Methodology
  const topValueSummary = orderedPlans
    .slice(0, 8)
    .map((p) => {
      const m = planComparableMonthlyPrice(p)
      const r = planRequestsPerYuan(p)
      return `- **${p.product}** (${p.company}): ${m !== undefined ? `¥${m}/月起` : "按量"}${r !== undefined ? ` · 约 ${Math.round(r * 10) / 10} 次/元` : ""}`
    })
    .join("\n")

  docs.push({
    path: "about/overview.md",
    title: "国内Coding Plan对比 — 站点概览与跨平台换算口径",
    url: `${SiteOrigin}/#about`,
    keywords:
      "coding plan 对比 性价比 排行 概览 关于本站 换算 口径 API请求 请求次数 Token 首月优惠 llms.txt api plans.json openapi",
    body: `收录 ${orderedPlans.length} 家国内外主流 AI Coding Plan 编程订阅套餐，对比月付/季付/年付价格、首月优惠、5小时/周/月配额、支持模型、兼容工具、官方 API Base URL 与每元等效请求数。跨平台换算：1 次对话轮次 ≈ 7.5 次模型 API 调用；1 次模型 API 调用 ≈ 60,000 tokens（含 prompt cache）。`,
    markdown: [
      "# 国内Coding Plan对比 — 站点概览与性价比排行说明",
      `Source: ${SiteOrigin}/#about`,
      "",
      `本站持续更新 ${orderedPlans.length} 家国内外主流 AI Coding Plan（AI编程订阅套餐）的定价、限额、模型、工具与官方 API 接口信息。`,
      "",
      "## 跨平台计量换算口径",
      "- **对话轮次 ↔ 模型调用**：1 次对话/提问轮次 ≈ 7.5 次模型 API 调用。",
      "- **Token ↔ 模型调用**：1 次 Agent 模型 API 调用 ≈ 60,000 tokens（含 prompt cache）。",
      "- **周期换算**：常规档位按 月配额 = 2 × 周配额 = 15 × 5小时配额 对齐，仅作为跨平台参考基准。",
      "",
      "## 默认性价比排序前 8 名",
      topValueSummary,
      "",
      "## Machine-Readable Endpoints",
      `- Full JSON Catalog: ${SiteOrigin}/api/plans.json`,
      `- Full Markdown Tables: ${SiteOrigin}/llms-full.txt`,
      `- Compact Overview: ${SiteOrigin}/llms.txt`,
      `- API Latency Test: ${SiteOrigin}/ping`,
    ].join("\n"),
  })

  // 2. API Latency Test (/ping) & Official Endpoints Directory
  docs.push({
    path: PING_ENDPOINTS_DOC_PATH,
    title: `AI Coding Plan API 测速与官方接口地址 (${PING_ENDPOINTS.length} 个端点)`,
    url: `${SiteOrigin}/ping`,
    keywords: [
      "API 测速 ping 延迟 latency endpoint base url HTTP 连通率 抖动 TTFT 国内 海外",
      ...PING_ENDPOINTS.map((ep) => `${ep.provider} ${ep.company} ${ep.product} ${ep.url}`),
    ].join(" "),
    body: `在线浏览器免登录 HTTP Ping 测速工具，覆盖 ${PING_ENDPOINTS.length} 个国内与海外 AI Coding Plan 官方 API 端点，实时展示平均延迟、最快响应、抖动与连通率。`,
    markdown: renderPingEndpointsMarkdown(PING_ENDPOINTS),
  })

  // 3. Homepage FAQs
  faqItems.forEach((item, idx) => {
    docs.push({
      path: `faq/home-${idx + 1}.md`,
      title: item.q,
      url: `${SiteOrigin}/#faq`,
      keywords: `FAQ 常见问题 ${item.q}`,
      body: item.a,
      markdown: [`# ${item.q}`, `Source: ${SiteOrigin}/#faq`, "", item.a].join("\n"),
    })
  })

  // 4. Ping Page FAQs
  PING_FAQS.forEach((item, idx) => {
    docs.push({
      path: `ping/faq-${idx + 1}.md`,
      title: item.q,
      url: `${SiteOrigin}/ping#faq`,
      keywords: `测速 FAQ 延迟 ping 超时 TTFT ${item.q}`,
      body: item.a,
      markdown: [`# ${item.q}`, `Source: ${SiteOrigin}/ping#faq`, "", item.a].join("\n"),
    })
  })

  return docs
}

type SearchIndex = {
  docs: IndexedDocument[]
  idf: Map<string, number>
  avgBodyLen: number
}

const SEARCH_INDEX: SearchIndex = (() => {
  const rawDocs = buildStaticDocuments()
  const df = new Map<string, number>()
  const indexed: IndexedDocument[] = []
  let totalBodyLen = 0

  for (const doc of rawDocs) {
    const titleTf = tokenizeWeighted(doc.title)
    const keywordTf = tokenizeWeighted(doc.keywords)
    const bodyTf = tokenizeWeighted(doc.body)
    let bodyLen = 0
    for (const w of bodyTf.values()) bodyLen += w
    totalBodyLen += bodyLen

    const seen = new Set<string>([...titleTf.keys(), ...keywordTf.keys(), ...bodyTf.keys()])
    for (const term of seen) {
      df.set(term, (df.get(term) ?? 0) + 1)
    }

    indexed.push({
      doc,
      titleTf,
      keywordTf,
      bodyTf,
      bodyLen: Math.max(1, bodyLen),
      normalizedTitle: normalizeText(`${doc.title} ${doc.keywords}`),
      normalizedText: normalizeText(`${doc.title} ${doc.keywords} ${doc.body}`),
    })
  }

  const N = indexed.length
  const idf = new Map<string, number>()
  for (const [term, freq] of df.entries()) {
    idf.set(term, Math.log(1 + (N - freq + 0.5) / (freq + 0.5)))
  }

  return {
    docs: indexed,
    idf,
    avgBodyLen: totalBodyLen / Math.max(1, N),
  }
})()

function expandQueryTokens(query: string): Map<string, number> {
  const base = tokenizeWeighted(query)
  const expanded = new Map(base)

  // Match aliases against both raw tokens and contiguous normalized substrings
  const normalized = normalizeText(query)
  for (const [term, peers] of ALIAS_LOOKUP.entries()) {
    const isHit =
      base.has(term) ||
      (term.length >= 2 && /[\u4e00-\u9fff]/.test(term) && normalized.includes(term))
    if (!isHit) continue

    for (const peer of peers) {
      const peerTokens = tokenizeWeighted(peer)
      for (const [pt, pw] of peerTokens.entries()) {
        const boosted = pw * 0.65
        const prev = expanded.get(pt) ?? 0
        if (boosted > prev) expanded.set(pt, boosted)
      }
    }
  }

  return expanded
}

function bm25Term(tf: number, dl: number, avgdl: number, k1 = 1.2, b = 0.5): number {
  if (tf <= 0) return 0
  return (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / avgdl)))
}

export function clampSearchLimit(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined || raw === "") return DEFAULT_SEARCH_LIMIT
  const parsed = typeof raw === "number" ? raw : Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return DEFAULT_SEARCH_LIMIT
  return Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.trunc(parsed)))
}

export function searchSiteForAgents(query: string, limit = DEFAULT_SEARCH_LIMIT): AgentSearchResult[] {
  const trimmed = query.trim()
  if (!trimmed) return []

  const maxResults = clampSearchLimit(limit)
  const normalizedQuery = normalizeText(trimmed)
  const queryTokens = expandQueryTokens(trimmed)
  if (queryTokens.size === 0) return []

  const hasValueIntent = VALUE_INTENT_PATTERN.test(trimmed)
  const scored: Array<{ doc: SearchDocument; raw: number }> = []

  for (const item of SEARCH_INDEX.docs) {
    let raw = 0
    let matchedTerms = 0

    for (const [term, qWeight] of queryTokens.entries()) {
      const idf = SEARCH_INDEX.idf.get(term)
      if (idf === undefined) continue

      const titleHit = item.titleTf.get(term) ?? 0
      const keywordHit = item.keywordTf.get(term) ?? 0
      const bodyHit = item.bodyTf.get(term) ?? 0
      if (titleHit === 0 && keywordHit === 0 && bodyHit === 0) continue

      matchedTerms += 1
      const fieldScore =
        bm25Term(titleHit, 8, 8, 1.2, 0.2) * 4.0 +
        bm25Term(keywordHit, 24, 24, 1.2, 0.25) * 2.6 +
        bm25Term(bodyHit, item.bodyLen, SEARCH_INDEX.avgBodyLen, 1.2, 0.5) * 1.0

      raw += idf * qWeight * fieldScore
    }

    if (raw <= 0 || matchedTerms === 0) continue

    // Exact phrase boost in title/keywords or full text
    if (normalizedQuery.length >= 2) {
      if (item.normalizedTitle.includes(normalizedQuery)) {
        raw *= 1.45
      } else if (item.normalizedText.includes(normalizedQuery)) {
        raw *= 1.18
      }
    }

    // Gentle value/ranking tie-breaker when user asks for cheapest / most cost-effective plans
    if (hasValueIntent && item.doc.planRank !== undefined) {
      const rankBoost = 1 + Math.max(0, 1 - item.doc.planRank / plans.length) * 0.18
      raw *= rankBoost
    }

    scored.push({ doc: item.doc, raw })
  }

  if (scored.length === 0) return []

  scored.sort((a, b) => {
    if (b.raw !== a.raw) return b.raw - a.raw
    return (a.doc.planRank ?? 999) - (b.doc.planRank ?? 999)
  })

  const topRaw = scored[0].raw
  const minThreshold = topRaw * 0.12

  const selected = scored.filter((entry) => entry.raw >= minThreshold).slice(0, maxResults)
  const matchedPlanIds = new Set(
    selected.map((entry) => entry.doc.planId).filter((id): id is string => Boolean(id)),
  )

  return selected.map((entry) => {
    const markdown =
      entry.doc.path === PING_ENDPOINTS_DOC_PATH
        ? renderPingEndpointsMarkdown(
            selectMatchingPingEndpoints(trimmed, queryTokens, matchedPlanIds),
          )
        : entry.doc.markdown
    return {
      path: entry.doc.path,
      title: entry.doc.title,
      url: entry.doc.url,
      score: Math.round(Math.min(1, entry.raw / topRaw) * 1000) / 1000,
      markdown,
    }
  })
}

function sanitizeQueryForHeading(query: string): string {
  return query.replace(/[\r\n]+/g, " ").replace(/"/g, '\\"').trim()
}

export function renderAgentSearchMarkdown(query: string, limit = DEFAULT_SEARCH_LIMIT): string {
  const safeQuery = sanitizeQueryForHeading(query)
  const results = searchSiteForAgents(query, limit)

  if (results.length === 0) {
    return [
      `# Search results for: "${safeQuery}"`,
      "",
      "No matching results found.",
      "",
      `For the full dataset, fetch \`${SiteOrigin}/llms-full.txt\` or \`${SiteOrigin}/api/plans.json\`.`,
      "",
    ].join("\n")
  }

  const sections = results.map(
    (r) => `## ${r.path} (score: ${r.score.toFixed(3)})\n\n${r.markdown}`,
  )

  return `# Search results for: "${safeQuery}"\n\n${sections.join("\n\n---\n\n")}\n`
}
