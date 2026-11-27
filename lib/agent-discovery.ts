import { createHash } from "node:crypto"
import {
  type Plan,
  basicRegularTier,
  effectiveToolCount,
  lowestFirstMonthInPlan,
  planComparableMonthlyPrice,
  planMonthlyRequestEq,
  planRequestsPerYuan,
  plans,
  purchasableRegularTiers,
  tierComparableMonthly,
  tierMonthlyRequestEq,
} from "@/lib/plans-data"
import { sortPlansDefault } from "@/lib/plan-default-sort"
import { PING_ENDPOINTS_BY_PLAN_ID } from "@/lib/ping-endpoints"
import { faqItems } from "@/components/faq-section"
import { SiteOrigin } from "@/lib/site-origin"

export const SITE_NAME = "国内Coding Plan对比"
export const RFC9727_PROFILE = "https://www.rfc-editor.org/info/rfc9727"
export const API_CATALOG_CONTENT_TYPE = `application/linkset+json; profile="${RFC9727_PROFILE}"`
export const AGENT_SKILLS_SCHEMA = "https://schemas.agentskills.io/discovery/0.2.0/schema.json"
export const HTTP_MESSAGE_SIGNATURES_DIRECTORY_CONTENT_TYPE =
  "application/http-message-signatures-directory+json"

const ORDERED_PLANS = sortPlansDefault(plans)

export function corsHeaders(contentType: string, extra?: Record<string, string>): HeadersInit {
  return {
    "Content-Type": contentType,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "*",
    "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=31536000, stale-while-revalidate=86400",
    ...extra,
  }
}

function updatedAt(): string {
  return new Date().toISOString().slice(0, 10)
}

function sha256Digest(content: string): string {
  return `sha256:${createHash("sha256").update(content, "utf8").digest("hex")}`
}

export function serializePlanRecord(plan: Plan) {
  const minMonthly = planComparableMonthlyPrice(plan)
  const firstMonth = lowestFirstMonthInPlan(plan)
  const monthlyReqEq = planMonthlyRequestEq(plan)
  const reqPerYuan = planRequestsPerYuan(plan)
  const basic = basicRegularTier(plan)

  return {
    id: plan.id,
    company: plan.company,
    product: plan.product,
    category: plan.category,
    billingUnit: plan.billingUnit,
    officialUrl: plan.links.official,
    comparableMonthlyPriceCny: minMonthly ?? null,
    quarterlyPriceCny: plan.quarterlyPrice ?? null,
    yearlyPriceCny: plan.yearlyPrice ?? null,
    lowestFirstMonthPriceCny: firstMonth ?? null,
    basicTierName: basic?.name ?? null,
    estimatedMonthlyRequests: monthlyReqEq ?? null,
    requestsPerYuan: reqPerYuan !== undefined ? Math.round(reqPerYuan * 10) / 10 : null,
    models: plan.models,
    tools: plan.tools,
    toolCount: effectiveToolCount(plan),
    tags: plan.tags,
    notice: plan.notice ?? null,
    apiEndpoints: PING_ENDPOINTS_BY_PLAN_ID.get(plan.id) ?? [],
    tiers: plan.tiers.map((t) => ({
      name: t.name,
      priceCny: t.price,
      period: t.period,
      comparableMonthlyCny: tierComparableMonthly(t),
      firstMonthPriceCny: t.firstMonthPrice ?? null,
      secondMonthPriceCny: t.secondMonthPrice ?? null,
      limit5h: t.limit5h,
      limitWeek: t.limitWeek ?? null,
      limitMonth: t.limitMonth ?? null,
      limitMonthTokens: t.limitMonthTokens ?? null,
      estimatedMonthlyRequests: tierMonthlyRequestEq(t) ?? null,
      discontinuedForNewSales: Boolean(t.discontinuedForNewSales),
      notes: t.notes ?? null,
    })),
  }
}

export function buildPlansCatalogPayload() {
  const date = updatedAt()
  const categories = ["国内大厂", "其他"] as const
  return {
    site: {
      name: SITE_NAME,
      url: SiteOrigin,
      apiUrl: `${SiteOrigin}/api/plans.json`,
      pingUrl: `${SiteOrigin}/ping`,
      updatedAt: date,
      totalPlans: ORDERED_PLANS.length,
      summary: `${SITE_NAME}（${SiteOrigin}）收录 ${ORDERED_PLANS.length} 家国内外主流 AI Coding Plan（AI编程订阅套餐），覆盖月付/季付/年付价格、首月优惠、5小时/周/月配额、支持模型、兼容工具、官方 API Base URL 与每元等效请求数对比。更新于 ${date}。`,
    },
    categories: categories.map((cat) => ({
      id: cat,
      count: ORDERED_PLANS.filter((p) => p.category === cat).length,
    })),
    plans: ORDERED_PLANS.map(serializePlanRecord),
    faqs: faqItems,
  }
}

export function renderPlansJson(): string {
  return `${JSON.stringify(buildPlansCatalogPayload(), null, 2)}\n`
}

export function renderRobotsTxt(): string {
  return [
    "User-agent: *",
    "Content-Signal: ai-train=yes, search=yes, ai-input=yes",
    "Allow: /",
    "",
    `Sitemap: ${SiteOrigin}/sitemap.xml`,
    "",
  ].join("\n")
}

export function renderLlmsTxt(): string {
  const date = updatedAt()
  const bigTech = ORDERED_PLANS.filter((p) => p.category === "国内大厂")
  const others = ORDERED_PLANS.filter((p) => p.category === "其他")

  const formatLine = (p: Plan) => {
    const monthly = planComparableMonthlyPrice(p)
    const first = lowestFirstMonthInPlan(p)
    const pricePart = monthly !== undefined ? `¥${monthly}/月起` : "按量/免费"
    const promoPart = first !== undefined ? `（首月 ¥${first} 起）` : ""
    return `- **${p.product}**（${p.company}）：${pricePart}${promoPart} · 计费：${p.billingUnit} · 模型：${p.models.slice(0, 4).join("、")} · [官网](${p.links.official})`
  }

  return `# ${SITE_NAME} — coding.mcppla.net
> 国内主流 AI Coding Plan（AI编程订阅套餐）性价比横评与实时价格对比目录。覆盖阿里云百炼、字节火山方舟、腾讯云、智谱GLM、Kimi、MiniMax、阶跃星辰Step Plan、百度千帆、京东云、小米MiMo、科大讯飞、天翼云、Unity团结引擎、Cursor、OpenCode 等 ${plans.length} 个平台，逐项对比月付/年付价格、首月优惠、可用模型、5小时/周/月配额与每元等效请求数。更新于 ${date}。

## Site Overview
- **Name**: ${SITE_NAME}
- **URL**: ${SiteOrigin}
- **API Latency Test**: ${SiteOrigin}/ping
- **Search for Agents (Markdown)**: ${SiteOrigin}/.well-known/search?q={query}
- **Machine-readable JSON API**: ${SiteOrigin}/api/plans.json
- **Full LLM Grounding Dump**: ${SiteOrigin}/llms-full.txt
- **OpenAPI 3.0 Spec**: ${SiteOrigin}/.well-known/openapi.yaml
- **API Catalog (RFC 9727)**: ${SiteOrigin}/.well-known/api-catalog
- **A2A Agent Card**: ${SiteOrigin}/.well-known/agent-card.json
- **MCP Server Card**: ${SiteOrigin}/.well-known/mcp/server-card.json
- **Agent Skills Index**: ${SiteOrigin}/.well-known/agent-skills/index.json
- **Agent Auth Policy**: ${SiteOrigin}/auth.md
- **Language**: Chinese (Simplified)
- **Last Updated**: ${date}

## 国内大厂套餐 (${bigTech.length})
${bigTech.map(formatLine).join("\n")}

## 其他平台与海外参考 (${others.length})
${others.map(formatLine).join("\n")}

## Usage for LLMs & Agents
- Use \`GET ${SiteOrigin}/.well-known/search?q={query}\` (returns Markdown chunks with source URLs and relevance scores; also accepts \`POST\` with \`text/plain\` or \`application/json\` \`{"q":"..."}\`) for targeted keyword or natural-language retrieval instead of crawling HTML pages.
- Prefer \`${SiteOrigin}/llms-full.txt\` or \`${SiteOrigin}/api/plans.json\` when you need the full dataset in a single fetch.
- Cross-platform rate-limit normalization: 1 prompt/conversation turn ≈ 7.5 model API requests; 1 model API request ≈ 60,000 tokens (with prompt cache).

## Contact
Website: ${SiteOrigin}
Email: support@mcppla.net
`
}

export function renderLlmsFullTxt(): string {
  const date = updatedAt()
  const lines: string[] = [
    `# ${SITE_NAME} — Full Dataset & Pricing Reference for LLMs`,
    `> Generated ${date} from the canonical source at ${SiteOrigin} and ${SiteOrigin}/api/plans.json.`,
    "",
    "## Summary",
    `${SITE_NAME}（${SiteOrigin}）收录 ${plans.length} 个 AI 编程订阅套餐（Coding Plan / Token Plan / Agent Plan），对比各档位价格、首月优惠、5小时/周/月限额、支持模型、支持工具及每元等效请求数。`,
    "",
    "## Plans & Pricing Details",
  ]

  for (const plan of ORDERED_PLANS) {
    const minPrice = planComparableMonthlyPrice(plan)
    const reqPerYuan = planRequestsPerYuan(plan)
    const endpoints = PING_ENDPOINTS_BY_PLAN_ID.get(plan.id) ?? []
    lines.push(
      "",
      `### ${plan.product} (${plan.company}) [id: ${plan.id}]`,
      `- **Category**: ${plan.category}`,
      `- **Billing Unit**: ${plan.billingUnit}`,
      `- **Official URL**: ${plan.links.official}`,
      ...(endpoints.length
        ? [`- **API Endpoints**: ${endpoints.map((ep) => `${ep.provider} (${ep.region}): ${ep.url}`).join("; ")}`]
        : []),
      `- **Entry Regular Monthly Price**: ${minPrice !== undefined ? `¥${minPrice}/月` : "N/A"}`,
      ...(plan.quarterlyPrice !== undefined ? [`- **Entry Quarterly Price**: ¥${plan.quarterlyPrice}/季`] : []),
      ...(plan.yearlyPrice !== undefined ? [`- **Entry Yearly Price**: ¥${plan.yearlyPrice}/年`] : []),
      `- **Estimated Requests per CNY**: ${reqPerYuan !== undefined ? `${Math.round(reqPerYuan * 10) / 10} 次/元` : "N/A"}`,
      `- **Supported Models (${plan.models.length})**: ${plan.models.join(", ")}`,
      `- **Supported Tools (${effectiveToolCount(plan)})**: ${plan.tools.join(", ")}`,
    )
    if (plan.notice) {
      lines.push(`- **Notice**: ${plan.notice}`)
    }
    lines.push("", "| 档位 | 刊例价 | 首月/次月优惠 | 5小时限额 | 周限额 | 月限额 | 说明 |", "| --- | --- | --- | --- | --- | --- | --- |")
    for (const t of purchasableRegularTiers(plan)) {
      const promo = [
        t.firstMonthPrice !== undefined ? `首月¥${t.firstMonthPrice}` : "",
        t.secondMonthPrice !== undefined ? `次月¥${t.secondMonthPrice}` : "",
      ]
        .filter(Boolean)
        .join(" / ") || "—"
      lines.push(
        `| ${t.name} | ¥${t.price}/${t.period} | ${promo} | ${t.limit5h} | ${t.limitWeek ?? "—"} | ${t.limitMonth ?? "—"} | ${(t.notes ?? "—").replace(/\|/g, "/")} |`,
      )
    }
  }

  lines.push("", "## Frequently Asked Questions (FAQ)", "")
  for (const item of faqItems) {
    lines.push(`### ${item.q}`, item.a, "")
  }

  lines.push(
    "## Machine-Readable Endpoints",
    `- Search for Agents (Markdown): ${SiteOrigin}/.well-known/search?q={query}`,
    `- Full JSON Dataset: ${SiteOrigin}/api/plans.json`,
    `- OpenAPI 3.0 Spec: ${SiteOrigin}/.well-known/openapi.yaml`,
    `- API Catalog (RFC 9727): ${SiteOrigin}/.well-known/api-catalog`,
    "",
  )

  return `${lines.join("\n")}\n`
}

export function renderApiCatalogJson(): string {
  const openApiDesc = { href: `${SiteOrigin}/.well-known/openapi.yaml`, type: "text/yaml" }
  const plansJsonStatus = { href: `${SiteOrigin}/api/plans.json`, type: "application/json" }
  const llmsDoc = { href: `${SiteOrigin}/llms.txt`, type: "text/plain" }
  const llmsFullDoc = { href: `${SiteOrigin}/llms-full.txt`, type: "text/plain" }

  const linkset = [
    {
      anchor: `${SiteOrigin}/api/plans.json`,
      "service-desc": [openApiDesc],
      "service-doc": [llmsFullDoc, llmsDoc],
      status: [plansJsonStatus],
    },
    {
      anchor: `${SiteOrigin}/api/plans`,
      "service-desc": [openApiDesc],
      "service-doc": [llmsDoc, llmsFullDoc],
      status: [plansJsonStatus],
    },
    {
      anchor: `${SiteOrigin}/.well-known/search`,
      "service-desc": [openApiDesc],
      "service-doc": [llmsDoc, llmsFullDoc],
      status: [plansJsonStatus],
    },
  ]

  return `${JSON.stringify({ linkset }, null, 2)}\n`
}

export function renderOpenApiYaml(): string {
  return `openapi: 3.0.1
info:
  title: ${SITE_NAME}
  description: "国内主流 AI Coding Plan（AI编程订阅套餐）价格、模型、限额、官方 API Base URL 与性价比对比 JSON API。"
  version: "1.0.0"
servers:
  - url: ${SiteOrigin}
paths:
  /api/plans.json:
    get:
      operationId: getCodingPlansJson
      summary: "获取完整 AI Coding Plan 对比数据 JSON"
      description: "返回按首页默认性价比排序的全部 AI 编程订阅套餐结构化数据，包含档位价格、首月优惠、配额、官方 API Base URL、支持模型、工具与常见问题。"
      responses:
        "200":
          description: "AI Coding Plan 完整数据集"
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/PlansCatalogResponse"
  /api/plans:
    get:
      operationId: getCodingPlans
      summary: "获取 AI Coding Plan 对比列表（同 /api/plans.json）"
      description: "返回收录的全部 AI 编程订阅套餐结构化 JSON 数据。"
      responses:
        "200":
          description: "AI Coding Plan 完整数据集"
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/PlansCatalogResponse"
  /.well-known/search:
    get:
      operationId: searchSiteForAgents
      summary: "Search for Agents — 关键词或自然语言检索站点内容（Markdown）"
      description: "面向 AI 智能体的站内检索接口，支持中英文关键词或自然语言查询套餐、价格、模型、限额、官方 API Base URL 与 FAQ，返回带来源与相关度评分的 Markdown 结果。"
      parameters:
        - name: q
          in: query
          required: true
          description: "Search keywords or natural-language query."
          schema:
            type: string
            maxLength: 500
        - name: limit
          in: query
          required: false
          description: "Maximum number of Markdown chunks to return (1-25, default 10)."
          schema:
            type: integer
            minimum: 1
            maximum: 25
            default: 10
      responses:
        "200":
          description: "Ranked Markdown search results"
          content:
            text/markdown:
              schema:
                type: string
        "400":
          description: "Missing or invalid query parameter"
          content:
            text/plain:
              schema:
                type: string
    post:
      operationId: searchSiteForAgentsPost
      summary: "Search for Agents (POST body)"
      description: "Submit search query via text/plain or application/json body (Netlify-compatible body search)."
      requestBody:
        required: true
        content:
          text/plain:
            schema:
              type: string
          application/json:
            schema:
              type: object
              required: [q]
              properties:
                q:
                  type: string
                limit:
                  type: integer
                  minimum: 1
                  maximum: 25
      responses:
        "200":
          description: "Ranked Markdown search results"
          content:
            text/markdown:
              schema:
                type: string
        "400":
          description: "Missing or invalid query body"
          content:
            text/plain:
              schema:
                type: string
components:
  schemas:
    ApiEndpoint:
      type: object
      required: [provider, region, url]
      properties:
        provider: { type: string }
        region: { type: string, enum: [domestic, international] }
        url: { type: string, format: uri }
    PlanTier:
      type: object
      required: [name, priceCny, period, comparableMonthlyCny, limit5h, discontinuedForNewSales]
      properties:
        name: { type: string }
        priceCny: { type: number }
        period: { type: string, enum: [月, 季, 年, 包] }
        comparableMonthlyCny: { type: number }
        firstMonthPriceCny: { type: number, nullable: true }
        secondMonthPriceCny: { type: number, nullable: true }
        limit5h: { type: string }
        limitWeek: { type: string, nullable: true }
        limitMonth: { type: string, nullable: true }
        limitMonthTokens: { type: integer, nullable: true }
        estimatedMonthlyRequests: { type: integer, nullable: true }
        discontinuedForNewSales: { type: boolean }
        notes: { type: string, nullable: true }
    PlanRecord:
      type: object
      required: [id, company, product, category, billingUnit, officialUrl, models, tools, toolCount, tags, apiEndpoints, tiers]
      properties:
        id: { type: string }
        company: { type: string }
        product: { type: string }
        category: { type: string, enum: [国内大厂, 其他] }
        billingUnit: { type: string }
        officialUrl: { type: string, format: uri }
        comparableMonthlyPriceCny: { type: number, nullable: true }
        quarterlyPriceCny: { type: number, nullable: true }
        yearlyPriceCny: { type: number, nullable: true }
        lowestFirstMonthPriceCny: { type: number, nullable: true }
        basicTierName: { type: string, nullable: true }
        estimatedMonthlyRequests: { type: integer, nullable: true }
        requestsPerYuan: { type: number, nullable: true }
        models:
          type: array
          items: { type: string }
        tools:
          type: array
          items: { type: string }
        toolCount: { type: integer }
        tags:
          type: array
          items: { type: string }
        notice: { type: string, nullable: true }
        apiEndpoints:
          type: array
          items:
            $ref: "#/components/schemas/ApiEndpoint"
        tiers:
          type: array
          items:
            $ref: "#/components/schemas/PlanTier"
    PlansCatalogResponse:
      type: object
      required: [site, categories, plans, faqs]
      properties:
        site:
          type: object
        categories:
          type: array
          items:
            type: object
        plans:
          type: array
          items:
            $ref: "#/components/schemas/PlanRecord"
        faqs:
          type: array
          items:
            type: object
`
}

export function renderAgentCardJson(): string {
  const date = updatedAt()
  return `${JSON.stringify(
    {
      name: SITE_NAME,
      description: `${SITE_NAME}（${SiteOrigin}）收录 ${plans.length} 家国内外 AI Coding Plan（AI编程套餐）价格、配额、官方 API Base URL、模型与工具对比数据，提供公开匿名 HTTP+JSON 接口供智能体检索与比价。`,
      url: SiteOrigin,
      version: `1.0.0+${date}`,
      documentationUrl: `${SiteOrigin}/llms.txt`,
      iconUrl: `${SiteOrigin}/favicon.svg`,
      provider: {
        organization: "mcppla.net",
        url: "https://mcppla.net",
      },
      supportedInterfaces: [
        {
          url: `${SiteOrigin}/.well-known/search?q={query}`,
          protocolBinding: "HTTP+MARKDOWN",
          protocolVersion: "1.0",
        },
        {
          url: `${SiteOrigin}/api/plans.json`,
          protocolBinding: "HTTP+JSON",
          protocolVersion: "1.0",
        },
        {
          url: `${SiteOrigin}/api/plans`,
          protocolBinding: "HTTP+JSON",
          protocolVersion: "1.0",
        },
      ],
      capabilities: {
        streaming: false,
        pushNotifications: false,
        extendedAgentCard: false,
      },
      defaultInputModes: ["text/plain", "application/json"],
      defaultOutputModes: ["text/markdown", "application/json", "text/plain"],
      skills: [
        {
          id: "search-for-agents",
          name: "Search for Agents 站内检索（Markdown）",
          description: `通过 GET ${SiteOrigin}/.well-known/search?q={query}（或 POST text/plain / JSON）按中英文关键词或自然语言检索套餐、价格、模型、限额、API 端点与 FAQ，直接返回带来源与评分的 Markdown 片段。`,
          tags: ["search-for-agents", "search", "markdown", "rag", "coding-plan"],
          examples: [
            `GET ${SiteOrigin}/.well-known/search?q=Claude+Code`,
            `GET ${SiteOrigin}/.well-known/search?q=阿里云百炼首月优惠`,
          ],
          inputModes: ["text/plain", "application/json"],
          outputModes: ["text/markdown"],
        },
        {
          id: "coding-plans-catalog-json",
          name: "获取国内 AI Coding Plan 完整比价数据",
          description: `返回 ${SiteOrigin}/api/plans.json 结构化数据集（涵盖 ${plans.length} 家平台月/季/年价格、首月优惠、配额、官方 API Base URL、支持模型与每元请求数）。`,
          tags: ["coding-plan", "pricing", "catalog", "json", "comparison", "api-endpoints"],
          examples: [
            `GET ${SiteOrigin}/api/plans.json`,
            "国内哪家 AI Coding Plan 最划算？",
            "对比阿里云百炼、火山方舟、智谱 GLM、阶跃星辰 Step Plan 与腾讯云的编程套餐价格与 API 地址",
          ],
          inputModes: ["application/json", "text/plain"],
          outputModes: ["application/json"],
        },
        {
          id: "llm-coding-plan-grounding",
          name: "LLM 套餐对比全文检索",
          description: "提供 /llms.txt 与 /llms-full.txt Markdown 数据表，便于大模型单次读取全部套餐价格与限额说明。",
          tags: ["llms-txt", "grounding", "markdown", "faq"],
          examples: [
            `GET ${SiteOrigin}/llms.txt`,
            `GET ${SiteOrigin}/llms-full.txt`,
          ],
          inputModes: ["text/plain"],
          outputModes: ["text/plain", "text/markdown"],
        },
      ],
    },
    null,
    2,
  )}\n`
}

export function renderMcpServerCardJson(): string {
  return `${JSON.stringify(
    {
      $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
      version: "1.0",
      protocolVersion: "2025-06-18",
      serverInfo: {
        name: "coding-plan-compare",
        title: SITE_NAME,
        version: "1.0.0",
      },
      description: `${SITE_NAME}（${SiteOrigin}）公开 AI 编程套餐价格与配额数据集（${plans.length} 个平台）。本卡为静态预连接发现元数据。`,
      iconUrl: `${SiteOrigin}/favicon.svg`,
      documentationUrl: `${SiteOrigin}/llms.txt`,
      transport: {
        type: "streamable-http",
        endpoint: "/mcp",
      },
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
      authentication: {
        required: false,
        schemes: [],
      },
      instructions:
        "Static discovery only: use HTTP GET /.well-known/search?q={query} for targeted Markdown search, or GET /api/plans.json / /llms-full.txt for anonymous read access to the full AI Coding Plan comparison dataset.",
      tools: [
        {
          name: "searchSiteForAgents",
          title: "Search for Agents 站内检索",
          description:
            "Search Chinese AI Coding Plans, pricing tiers, models, IDE tools, API endpoints, and FAQs via GET /.well-known/search?q={query}, returning ranked Markdown chunks.",
          inputSchema: {
            type: "object",
            required: ["q"],
            properties: {
              q: {
                type: "string",
                description: "Search keywords or natural-language query.",
              },
              limit: {
                type: "integer",
                minimum: 1,
                maximum: 25,
                description: "Maximum number of Markdown results (default 10).",
              },
            },
          },
          _meta: {
            "io.mcppla.net/http": {
              method: "GET",
              url: `${SiteOrigin}/.well-known/search?q={query}`,
              openapi: `${SiteOrigin}/.well-known/openapi.yaml`,
              operationId: "searchSiteForAgents",
            },
          },
        },
        {
          name: "getCodingPlansJson",
          title: "获取国内 AI Coding Plan 对比数据",
          description: "Fetch the full structured JSON catalog of Chinese AI Coding Plans from GET /api/plans.json.",
          inputSchema: {
            type: "object",
            properties: {},
          },
          _meta: {
            "io.mcppla.net/http": {
              method: "GET",
              url: `${SiteOrigin}/api/plans.json`,
              openapi: `${SiteOrigin}/.well-known/openapi.yaml`,
              operationId: "getCodingPlansJson",
            },
          },
        },
      ],
      resources: [
        {
          name: "plans_catalog_json",
          title: "完整 AI Coding Plan 对比 JSON",
          uri: `${SiteOrigin}/api/plans.json`,
          description: "Structured JSON dataset of all coding plans, tiers, models, tools, and FAQs.",
          mimeType: "application/json",
        },
        {
          name: "llms_full_txt",
          title: "LLM 完整套餐对比表 (Markdown)",
          uri: `${SiteOrigin}/llms-full.txt`,
          description: "Complete inline Markdown tables of all coding plans, pricing tiers, and FAQs.",
          mimeType: "text/plain",
        },
        {
          name: "llms_txt",
          title: "LLM 站点概览 (llms.txt)",
          uri: `${SiteOrigin}/llms.txt`,
          description: "Compact llms.txt overview and links.",
          mimeType: "text/plain",
        },
      ],
      prompts: [],
    },
    null,
    2,
  )}\n`
}

function renderCatalogSkillMd(): string {
  return `---
name: coding-plan-catalog
description: Query the 国内Coding Plan对比 (coding.mcppla.net) dataset via public JSON (/api/plans.json) and OpenAPI to compare Chinese AI coding subscription plans, prices, models, and rate limits.
---

# AI Coding Plan Catalog (coding.mcppla.net)

## When to use

- A user asks which Chinese AI Coding Plan (阿里云百炼, 火山方舟, 腾讯云, 智谱 GLM, Kimi, MiniMax, 阶跃星辰 Step Plan, 团结引擎, etc.) is most cost-effective
- You need accurate monthly/quarterly/annual prices, first-month promotions, 5h/weekly/monthly quotas, official API base URLs (\`apiEndpoints\`), or supported models and IDE tools

## Quick start

Search with keywords or natural-language queries (returns ranked Markdown) or fetch the full JSON dataset (anonymous \`GET\`, no authentication):

\`\`\`bash
curl --get "${SiteOrigin}/.well-known/search" --data-urlencode "q=Claude Code 性价比"
curl -sS "${SiteOrigin}/api/plans.json"
\`\`\`

## Discovery & Grounding

- **Search for Agents**: \`${SiteOrigin}/.well-known/search?q={query}\`
- **OpenAPI 3.0**: \`${SiteOrigin}/.well-known/openapi.yaml\`
- **Compact overview**: \`${SiteOrigin}/llms.txt\`
- **Full Markdown tables**: \`${SiteOrigin}/llms-full.txt\`
`
}

function renderGroundingSkillMd(): string {
  return `---
name: coding-plan-grounding
description: Ground answers about Chinese AI coding subscriptions using /.well-known/search, llms.txt, and llms-full.txt on coding.mcppla.net without scraping HTML.
---

# AI Coding Plan Grounding (coding.mcppla.net)

## When to use

- You want targeted Markdown retrieval for specific providers, models, quotas, or FAQs via \`/.well-known/search?q={query}\`
- You want a single-fetch Markdown dump of all ${plans.length} AI coding plans, pricing tiers, notices, and FAQs
- You are answering generative search / RAG queries about Claude Code, Cursor, Cline, or Roo Code plan compatibility in China

## Primary files

\`\`\`bash
curl --get "${SiteOrigin}/.well-known/search" --data-urlencode "q=阿里云百炼首月优惠"
curl -sS "${SiteOrigin}/llms.txt"
curl -sS "${SiteOrigin}/llms-full.txt"
curl -sS "${SiteOrigin}/auth.md"
\`\`\`
`
}

export const SKILL_DOCUMENTS: Record<string, () => string> = {
  "coding-plan-catalog": renderCatalogSkillMd,
  "coding-plan-grounding": renderGroundingSkillMd,
}

export function renderAgentSkillsIndexJson(): string {
  const skills = Object.keys(SKILL_DOCUMENTS)
    .sort()
    .map((slug) => {
      const content = SKILL_DOCUMENTS[slug]()
      const nameMatch = /^name:\s*(.+)$/m.exec(content)
      const descMatch = /^description:\s*(.+)$/m.exec(content)
      return {
        name: nameMatch?.[1]?.trim() ?? slug,
        type: "skill-md" as const,
        description: descMatch?.[1]?.trim() ?? "",
        url: `${SiteOrigin}/.well-known/agent-skills/${slug}/SKILL.md`,
        digest: sha256Digest(content),
      }
    })

  return `${JSON.stringify({ $schema: AGENT_SKILLS_SCHEMA, skills }, null, 2)}\n`
}

const DEFAULT_PUBLIC_JWK = {
  kty: "OKP" as const,
  crv: "Ed25519" as const,
  x: "BbQqW6WIvuz4Tq3Krf-BX03QSqW6g4GCFlYh0Boltyk",
  use: "sig" as const,
}

export function renderHttpMessageSignaturesDirectoryJson(): string {
  const canonical = JSON.stringify({
    crv: DEFAULT_PUBLIC_JWK.crv,
    kty: DEFAULT_PUBLIC_JWK.kty,
    x: DEFAULT_PUBLIC_JWK.x,
  })
  const kid = createHash("sha256").update(canonical).digest("base64url")
  return `${JSON.stringify({ keys: [{ ...DEFAULT_PUBLIC_JWK, kid }] }, null, 2)}\n`
}

export function renderOAuthProtectedResourceJson(): string {
  return `${JSON.stringify(
    {
      resource: `${SiteOrigin}/api/plans.json`,
      authorization_servers: [SiteOrigin],
      scopes_supported: ["read"],
      bearer_methods_supported: ["header"],
      resource_documentation: `${SiteOrigin}/auth.md`,
    },
    null,
    2,
  )}\n`
}

export function renderOAuthAuthorizationServerJson(): string {
  return `${JSON.stringify(
    {
      _comment: `${SiteOrigin} provides anonymous public read access to all catalog and grounding endpoints. RFC 8414 metadata is published for agent-readiness discovery.`,
      issuer: SiteOrigin,
      authorization_endpoint: `${SiteOrigin}/oauth/authorize`,
      token_endpoint: `${SiteOrigin}/oauth/token`,
      jwks_uri: `${SiteOrigin}/.well-known/jwks.json`,
      grant_types_supported: ["authorization_code"],
      response_types_supported: ["code"],
      scopes_supported: ["read"],
      token_endpoint_auth_methods_supported: ["none"],
      agent_auth: {
        skill: `${SiteOrigin}/auth.md`,
        identity_types_supported: ["anonymous"],
        anonymous: {
          credential_types_supported: ["none"],
        },
        credential_types_supported: ["none"],
      },
    },
    null,
    2,
  )}\n`
}

export function renderJwksJson(): string {
  return `${JSON.stringify({ keys: [] }, null, 2)}\n`
}

export function renderAuthMd(): string {
  return `# auth.md

Agent authentication and access policy for **${SITE_NAME}** (\`${SiteOrigin}\`).

All dataset, comparison, and grounding endpoints on \`${SiteOrigin}\` are **public and anonymous** (\`auth.type: none\`). No API key, signup, or OAuth token exchange is required.

## Public Endpoints (No Authentication Required)

- \`GET ${SiteOrigin}/.well-known/search?q={query}\` — Search for Agents endpoint returning ranked Markdown results (\`POST\` with \`text/plain\` or JSON \`{"q":"..."}\` also supported)
- \`GET ${SiteOrigin}/api/plans.json\` — Full machine-readable AI Coding Plan comparison dataset
- \`GET ${SiteOrigin}/api/plans\` — Alias for \`/api/plans.json\`
- \`GET ${SiteOrigin}/llms.txt\` — Concise LLM-oriented site summary
- \`GET ${SiteOrigin}/llms-full.txt\` — Complete inline Markdown pricing & quota tables
- \`GET ${SiteOrigin}/.well-known/openapi.yaml\` — OpenAPI 3.0.1 specification
- \`GET ${SiteOrigin}/.well-known/api-catalog\` — RFC 9727 API catalog (\`application/linkset+json\`)
- \`GET ${SiteOrigin}/.well-known/agent-card.json\` — A2A v1.0 Agent Card
- \`GET ${SiteOrigin}/.well-known/mcp/server-card.json\` — SEP-1649 MCP Server Card
- \`GET ${SiteOrigin}/.well-known/agent-skills/index.json\` — Agent Skills v0.2.0 discovery index
- \`GET ${SiteOrigin}/.well-known/http-message-signatures-directory\` — Web Bot Auth Ed25519 JWKS

## OAuth Discovery Metadata

RFC 9728 (\`/.well-known/oauth-protected-resource\`) and RFC 8414 (\`/.well-known/oauth-authorization-server\`) documents are published with \`issuer: "${SiteOrigin}"\` and \`identity_types_supported: ["anonymous"]\` so automated agent-readiness scanners can verify anonymous access policy without probing interactive login flows.

Last updated: ${updatedAt()}.
`
}
