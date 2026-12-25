export type PlanCategory = "国内大厂" | "其他"

export function normalizeModelText(s: string): string {
  return s
    .toLowerCase()
    .replace(/-/g, " ")
    .trim()
    .replace(/\s+/g, " ")
}

/** 判断模型名是否匹配搜索词（忽略大小写与空格/连字符差异） */
export function modelMatchesQuery(model: string, query: string): boolean {
  return normalizeModelText(model).includes(normalizeModelText(query))
}

export type Plan = {
  id: string
  company: string
  product: string
  category: PlanCategory
  links: {
    official: string
    affiliate?: string
  }
  logo?: {
    src: string
    alt: string
  }
  models: string[]
  tiers: Tier[]
  billingUnit: "API请求" | "请求次数" | "按量计费" | "积分制" | "Token计费"
  tools: string[]
  toolCount: number
  tags: string[]
  /** 重要说明（展示在卡片内，如停售公告） */
  notice?: string
}

export type Tier = {
  name: string
  price: number
  firstMonthPrice?: number
  secondMonthPrice?: number  // 次月价格 (e.g., 次月半价)
  /** 包 = 一次性按量包（非连续月付） */
  period: "月" | "季" | "年" | "包"
  limit5h: string
  limitWeek?: string
  limitMonth?: string
  limit5hCount?: number      // 结构化：5小时配额（次）
  limitWeekCount?: number    // 结构化：7天配额（次）
  limitMonthCount?: number   // 结构化：30天配额（次）
  /** 月度 Token 配额（含官方公布的积分→Token 折算），用于跨计费单位比价 */
  limitMonthTokens?: number
  /** 直接给定的月等效模型调用次数（官方按积分/美元规则折算所得） */
  requestEqMonth?: number
  /** 配额按「对话/提问」计数（一次提问 ≈ 多次模型调用），而非按模型调用计数 */
  countsPrompts?: boolean
  isFirstMonthOnly?: boolean // 新人专享一次性，不计入最低月付
  /** 已停止接受新购（仍展示供参考，UI 删除线） */
  discontinuedForNewSales?: boolean
  notes?: string
}

/** 参与比价、卡片主价格的常规档位（排除停售新购；若全部停售则回退为全部常规档） */
export function purchasableRegularTiers(plan: Plan): Tier[] {
  const regular = plan.tiers.filter((t) => !t.isFirstMonthOnly)
  const active = regular.filter((t) => !t.discontinuedForNewSales)
  return active.length ? active : regular
}

/** 全套餐（含新人专享）中最低首月价对应档位；不停售档才计入 */
export function lowestFirstMonthTier(plan: Plan): Tier | undefined {
  let best: Tier | undefined
  for (const t of plan.tiers) {
    if (t.discontinuedForNewSales) continue
    if (t.firstMonthPrice === undefined || !Number.isFinite(t.firstMonthPrice)) continue
    if (best === undefined || t.firstMonthPrice < best.firstMonthPrice!) best = t
  }
  return best
}

/** 全套餐（含新人专享）中最低首月价；不停售档才计入 */
export function lowestFirstMonthInPlan(plan: Plan): number | undefined {
  return lowestFirstMonthTier(plan)?.firstMonthPrice
}

export function effectiveToolCount(plan: Plan): number {
  return Math.max(plan.toolCount, plan.tools.length)
}

/** 用于排序、入门价等：按量包按标价比较；月季年按折算月价 */
export function tierComparableMonthly(t: Tier): number {
  if (t.period === "季") return Math.round(t.price / 3)
  if (t.period === "年") return Math.round(t.price / 12)
  return t.price
}

/**
 * 跨计费单位比价的折算系数（均取自官方公开口径）：
 * - TOKENS_PER_REQUEST：一次 Agent 模型调用约消耗的 Token 数。
 *   OpenCode Go 官方观测均值约 5.3万–8.7万/次；腾讯 Hy 官方「35M tokens ≈ 70 轮问答」
 *   配合「简单任务约 5-10 次调用/轮」≈ 6.6万/次。两个独立来源收敛于 ~6万。
 * - CALLS_PER_PROMPT：一次对话/提问触发的模型调用次数。
 *   火山方舟/京东云官方口径「简单 Agent 任务约消耗 5-10 次调用」，取中值 7.5。
 * - 周→月、5小时→月：方舟/讯飞/京东官方档位均满足 月配额 = 2×周配额 = 15×5小时配额。
 */
export const TOKENS_PER_REQUEST = 60_000
export const CALLS_PER_PROMPT = 7.5
const WEEKS_PER_MONTH = 4
const FIVE_HOUR_WINDOWS_PER_MONTH = 15

/** 单档位月等效模型调用次数；无可信折算依据时返回 undefined */
export function tierMonthlyRequestEq(t: Tier): number | undefined {
  if (t.requestEqMonth !== undefined) return t.requestEqMonth
  if (t.limitMonthTokens !== undefined) return Math.round(t.limitMonthTokens / TOKENS_PER_REQUEST)
  const counted =
    t.limitMonthCount ??
    (t.limitWeekCount !== undefined
      ? t.limitWeekCount * WEEKS_PER_MONTH
      : t.limit5hCount !== undefined
        ? t.limit5hCount * FIVE_HOUR_WINDOWS_PER_MONTH
        : undefined)
  if (counted === undefined) return undefined
  return t.countsPrompts ? Math.round(counted * CALLS_PER_PROMPT) : counted
}

/** 可购档位中最低正价档（常规月价，不含首月优惠） */
export function lowestPaidRegularTier(plan: Plan): Tier | undefined {
  let best: Tier | undefined
  let minPrice = Infinity
  for (const t of purchasableRegularTiers(plan)) {
    const monthly = tierComparableMonthly(t)
    if (!Number.isFinite(monthly) || monthly <= 0) continue
    if (monthly < minPrice) {
      minPrice = monthly
      best = t
    }
  }
  return best
}

/** 对比基准档：最低付费档；无付费档时回退首档 */
export function basicRegularTier(plan: Plan): Tier | undefined {
  return lowestPaidRegularTier(plan) ?? purchasableRegularTiers(plan)[0]
}

/** 对比/排序用的常规月价：最低付费档正价；无付费档时回退首档（如全免费） */
export function planComparableMonthlyPrice(plan: Plan): number | undefined {
  const basic = basicRegularTier(plan)
  if (!basic) return undefined
  const monthly = tierComparableMonthly(basic)
  return Number.isFinite(monthly) ? monthly : undefined
}

/** 全平台月等效调用配额（最低付费档），用于「请求频次」排序 */
export function planMonthlyRequestEq(plan: Plan): number | undefined {
  const basic = lowestPaidRegularTier(plan)
  return basic ? tierMonthlyRequestEq(basic) : undefined
}

function tierMonthlyRateLimitEq(t: Tier | undefined): number | undefined {
  if (!t) return undefined
  if (t.limitMonthCount !== undefined) return t.limitMonthCount
  return tierMonthlyRequestEq(t)
}

/** 请求频次排序：先比 5 小时，再比每周，最后比每月（高者优先，无数据排后） */
export function comparePlanRateLimits(a: Plan, b: Plan): number {
  const ta = basicRegularTier(a)
  const tb = basicRegularTier(b)
  const cols: [number | undefined, number | undefined][] = [
    [ta?.limit5hCount, tb?.limit5hCount],
    [ta?.limitWeekCount, tb?.limitWeekCount],
    [tierMonthlyRateLimitEq(ta), tierMonthlyRateLimitEq(tb)],
  ]
  for (const [va, vb] of cols) {
    if (va === undefined && vb === undefined) continue
    if (va === undefined) return 1
    if (vb === undefined) return -1
    if (va !== vb) return vb - va
  }
  return 0
}

/** 性价比：每元每月可得的等效调用次数（最低付费档，常规月价，不含首月优惠） */
export function planRequestsPerYuan(plan: Plan): number | undefined {
  const basic = lowestPaidRegularTier(plan)
  if (!basic) return undefined
  const monthly = tierComparableMonthly(basic)
  if (!Number.isFinite(monthly) || monthly <= 0) return undefined
  const eq = tierMonthlyRequestEq(basic)
  if (eq === undefined) return undefined
  return eq / monthly
}

export const plans: Plan[] = [
  {
    id: "tuanjie-codely",
    company: "Unity团结引擎",
    product: "团结 Codely Plan",
    category: "国内大厂",
    links: {
      official: "https://codely.tuanjie.cn/pricing",
    },
    logo: { src: "/logos/unity-cn.png", alt: "Unity团结引擎" },
    notice:
      "首购赠送 10,000 积分。年付前 2 个月按 5 折计费，Ultra 档前 2 个月按 6 折计费，后 10 个月按 7 折计费。各档年付活动价与原价分别为 Lite ¥784 与 ¥1,176、Pro ¥2,624 与 ¥3,936、Max ¥5,184 与 ¥7,776、Ultra ¥10,561.6 与 ¥15,456。闲时窗口大语言模型积分消耗减半，扣费顺序依次为赠送积分、订阅积分和增值包。Max 每周加赠 10,000 积分即 25%，Ultra 每周加赠 18,750 积分即 30%。Ultra 不设 5 小时限额，仅受每周和每月额度约束。",
    models: [
      "DeepSeek V4 Flash",
      "DeepSeek V4.1 Flash",
      "GLM 5.3",
      "GLM 5.3 Flash",
      "Kimi K3",
      "Kimi K3.1 Pro",
    ],
    tiers: [
      {
        name: "Lite",
        price: 98,
        firstMonthPrice: 29.4,
        secondMonthPrice: 29.4,
        period: "月",
        limit5h: "800 积分",
        limitWeek: "4,000 积分",
        limitMonth: "16,000 积分",
        limit5hCount: 800,
        limitWeekCount: 4000,
        limitMonthCount: 16000,
        limitMonthTokens: 640_000_000,
        notes:
          "适合个人学习与轻量开发；主流热门编程模型集合；不支持视频生成。编码场景（Core/GLM-5.2、约 95% cache）约 160M Token/周（高峰）/ 320M（闲时）。",
      },
      {
        name: "Pro",
        price: 328,
        firstMonthPrice: 98.4,
        secondMonthPrice: 98.4,
        period: "月",
        limit5h: "3,200 积分",
        limitWeek: "16,000 积分",
        limitMonth: "64,000 积分",
        limit5hCount: 3200,
        limitWeekCount: 16000,
        limitMonthCount: 64000,
        limitMonthTokens: 2_560_000_000,
        notes:
          "适合高频编码与持续迭代；支持高阶编程/多模态模型与视频生成；更快生成速度与多任务并行。编码场景约 640M Token/周（高峰）/ 1.28B（闲时）。",
      },
      {
        name: "Max",
        price: 648,
        firstMonthPrice: 194.4,
        secondMonthPrice: 194.4,
        period: "月",
        limit5h: "8,000 积分",
        limitWeek: "40,000 积分",
        limitMonth: "200,000 积分",
        limit5hCount: 8000,
        limitWeekCount: 40000,
        limitMonthCount: 200000,
        limitMonthTokens: 8_000_000_000,
        notes:
          "适合重度开发与复杂任务、大型 Repo 长上下文分析；加赠 25%（每周赠 10,000 积分）；支持高阶多模态与旗舰编程模型，高峰期专属资源优先保障。编码场景约 1.6B Token/周（高峰）/ 3.2B（闲时）。",
      },
      {
        name: "Ultra",
        price: 1288,
        firstMonthPrice: 386.4,
        secondMonthPrice: 386.4,
        period: "月",
        limit5h: "无 5 小时窗口",
        limitWeek: "62,500 积分",
        limitMonth: "325,000 积分",
        limitWeekCount: 62500,
        limitMonthCount: 325000,
        limitMonthTokens: 13_000_000_000,
        notes:
          "面向日均 2万—3 万积分重度需求；仅受周/月额度约束；加赠 30%（每周赠 18,750 积分）；支持高阶多模态与旗舰编程模型，高峰期专属资源优先保障。编码场景约 1.56B Token/周（高峰）/ 3.12B（闲时）。",
      },
    ],
    billingUnit: "积分制",
    tools: ["Codely CLI", "Tuanjie AI IDE", "Tuanjie Cowork", "Unity Bridge", "VS Code", "JetBrains"],
    toolCount: 6,
    tags: ["闲时半价", "游戏开发"],
  },
  {
    id: "aliyun-token",
    company: "阿里云",
    product: "百炼 Token Plan",
    category: "国内大厂",
    links: {
      official:
        "https://www.aliyun.com/benefit/scene/tokenplan?source=5176.29345612&userCode=y44p2mtf",
      affiliate:
        "https://www.aliyun.com/benefit/scene/tokenplan?source=5176.29345612&userCode=y44p2mtf",
    },
    logo: { src: "/logos/qwen.svg", alt: "通义千问" },
    notice:
      "支持 Qwen4-Max 与 HappyWan 模型。Token Plan 与 Qoder CN 组合购买立减 ¥5。新客首购部分档位低至 5 折，邀请新用户最高可得 ¥1,000 代金券。个人版不设周限额，Credits 按月重置，且可与团队版同时持有。每日 22:00 至次日 08:00 UTC+8 的 Night Plan 及其他限时折扣以阿里云控制台订购页为准。",
    models: [
      "Qwen Auto",
      "Qwen 4.0 Max",
      "Qwen 3.8 Max",
      "Qwen 3.8 Flash",
      "Qwen3-VL Plus",
      "Qwen 3.7 Max",
      "Qwen 3.7 Plus",
      "Qwen 3.6 Flash",
      "Qwen Image 3.0 Pro",
      "Kimi K3",
      "DeepSeek V4 Pro",
      "DeepSeek V4.1 Flash",
      "GLM 5.3",
      "GLM 5.2",
      "MiniMax",
      "Wan3.0 Video",
      "HappyHorse 1.1 T2V",
      "HappyWan",
    ],
    tiers: [
      {
        name: "Lite 个人",
        price: 39,
        firstMonthPrice: 19.5,
        secondMonthPrice: 39,
        period: "月",
        limit5h: "-",
        limitMonth: "20,000 积分",
        limitMonthCount: 20000,
        notes: "新客首购低至 5 折 ¥19.5/月，续费 ¥39/月；20,000 Credits/月（较此前加量）；并发 Agent 1–2",
      },
      {
        name: "Essential 个人",
        price: 79,
        firstMonthPrice: 39.5,
        secondMonthPrice: 79,
        period: "月",
        limit5h: "-",
        limitMonth: "45,000 积分",
        limitMonthCount: 45000,
        notes: "新客首购低至 5 折 ¥39.5/月，续费 ¥79/月；45,000 Credits/月；并发 Agent 2–3",
      },
      {
        name: "Standard 个人",
        price: 139,
        period: "月",
        limit5h: "-",
        limitMonth: "80,000 积分",
        limitMonthCount: 80000,
        notes: "¥139/月；80,000 Credits/月；并发 Agent 3–4；Harness 12 项权益",
      },
      {
        name: "Pro 个人",
        price: 600,
        firstMonthPrice: 499,
        secondMonthPrice: 499,
        period: "月",
        limit5h: "-",
        limitMonth: "180,000 积分",
        notes: "限时 ¥499/月（原价 ¥600）；180,000 Credits/月；并发 Agent 6–8；附赠 AgentStudio 工具免费额度与折扣，不占 Credits",
      },
      {
        name: "个人用量包",
        price: 100,
        period: "月",
        limit5h: "-",
        limitMonth: "20,000 积分/个",
        notes: "¥100/个/月；需持有有效个人版订阅，最多 5 个；月额度用尽后补充，订阅月内未用 Credits 不结转",
      },
      {
        name: "标准座席",
        price: 198,
        firstMonthPrice: 150,
        secondMonthPrice: 198,
        period: "月",
        limit5h: "-",
        limitMonth: "25,000 积分/座席",
        notes: "首月起 ¥150/座席/月，续费 ¥198/座席/月；25,000 Credits/座席/月；支持多席位管理与用量分析",
      },
      {
        name: "高级座席",
        price: 698,
        firstMonthPrice: 550,
        secondMonthPrice: 698,
        period: "月",
        limit5h: "-",
        limitMonth: "100,000 积分/座席",
        notes: "首月起 ¥550/座席/月，续费 ¥698/座席/月；100,000 Credits/座席/月；承诺不使用数据训练模型",
      },
      {
        name: "尊享座席",
        price: 1398,
        firstMonthPrice: 1298,
        secondMonthPrice: 1398,
        period: "月",
        limit5h: "-",
        limitMonth: "250,000 积分/座席",
        notes: "首月起 ¥1,298/座席/月，续费 ¥1,398/座席/月；250,000 Credits/座席/月",
      },
      {
        name: "共享用量包",
        price: 5000,
        period: "包",
        limit5h: "-",
        limitMonth: "625,000 积分（有效期1个月）",
        notes: "¥5,000/个/月，625,000 Credits/个；座席月额度用尽后抵扣；到期未用额度不结转",
      },
    ],
    billingUnit: "积分制",
    tools: ["Claude Code", "Cursor", "Qwen Code", "Codex", "Qoder", "Qoder CN", "OpenClaw"],
    toolCount: 7,
    tags: ["Qwen4", "邀新有礼"],
  },
  {
    id: "ark",
    company: "字节跳动",
    product: "火山方舟 Coding Plan",
    category: "国内大厂",
    links: {
      official: "https://www.volcengine.com/activity/codingplan?utm_campaign=CG&utm_content=CG&utm_medium=CakeGrowth&utm_source=OWO&utm_term=CG&utm=cg&cgv=p3kqx4gnol",
      affiliate: "https://www.volcengine.com/activity/codingplan?utm_campaign=CG&utm_content=CG&utm_medium=CakeGrowth&utm_source=OWO&utm_term=CG&utm=cg&cgv=p3kqx4gnol",
    },
    logo: { src: "/logos/volcengine.png", alt: "火山引擎" },
    notice:
      "Lite 与 Pro 新购、续费和升配均按连续包月刊例价计费，分别为 ¥40 每月和 ¥200 每月。连续包季享 9.7 折，Lite 为 ¥116.40，Pro 为 ¥582。连续包年享 9.5 折，Lite 为 ¥456，Pro 为 ¥2,280。邀请优惠及部分模型的限时抵扣系数以火山方舟控制台和订购页为准。",
    models: [
      "Auto",
      "Doubao Seed 2.0",
      "Doubao Seed",
      "GLM 5.2",
      "GLM-5.4",
      "Kimi K2.7 Code",
      "Kimi-K3.1-pro",
      "MiniMax M3",
      "DeepSeek V4 Flash",
      "DeepSeek-V4.1-Flash-1017",
      "DeepSeek V4 Pro",
      "MiniMax M2.7",
      "Kimi K2.6",
    ],
    tiers: [
      {
        name: "Lite",
        price: 40,
        period: "月",
        limit5h: "~1,200 次",
        limitWeek: "9,000 次",
        limitMonth: "18,000 次",
        limit5hCount: 1200,
        limitWeekCount: 9000,
        limitMonthCount: 18000,
        notes: "连续包月 ¥40/月；连续包季 ¥116.40/季（刊例 ¥120）；连续包年 ¥456/年（刊例 ¥480）；满足个人开发者轻量化需求；邀请码 RZ3TQMRE",
      },
      {
        name: "Pro",
        price: 200,
        period: "月",
        limit5h: "~6,000 次",
        limitWeek: "45,000 次",
        limitMonth: "90,000 次",
        limit5hCount: 6000,
        limitWeekCount: 45000,
        limitMonthCount: 90000,
        notes: "连续包月 ¥200/月；连续包季 ¥582/季（刊例 ¥600）；连续包年 ¥2,280/年（刊例 ¥2,400）；5倍于 Lite 套餐用量；邀请码 RZ3TQMRE",
      },
    ],
    billingUnit: "API请求",
    tools: ["Claude Code", "Cursor", "Cline", "Codex CLI", "Kilo Code", "Roo Code", "OpenCode", "Moltbot", "OpenClaw", "Hermes Agent"],
    toolCount: 11,
    tags: ["Auto模式"],
  },
  {
    id: "ark-agent",
    company: "字节跳动",
    product: "火山方舟 Agent Plan",
    category: "国内大厂",
    links: {
      official: "https://www.volcengine.com/activity/agentplan?utm_campaign=CG&utm_content=CG&utm_medium=CakeGrowth&utm_source=OWO&utm_term=CG&utm=cg&cgv=ogewxv7kp2",
      affiliate: "https://www.volcengine.com/activity/agentplan?utm_campaign=CG&utm_content=CG&utm_medium=CakeGrowth&utm_source=OWO&utm_term=CG&utm=cg&cgv=ogewxv7kp2",
    },
    logo: { src: "/logos/volcengine.png", alt: "火山引擎" },
    notice:
      "2026-06-08 至 2027-03-31 期间，Small 与 Medium 新购、续费和升配享连续包月前 2 个月 2.5 折，分别为 ¥9.9 与 ¥49.9，第 3 个月起恢复刊例价 ¥40 与 ¥200。同期连续包季享 4.9 折，Small 为 ¥59.80，Medium 为 ¥299.80。连续包年享 8.7 折，Small 为 ¥419.80，Medium 为 ¥2,099.80。每账号限享 2 个月月付特惠，名额有限，资格在新购、续费和升配间共享且不因升档或退订重置。支持 1M 上下文，GLM-5.3 即将下线。",
    models: [
      "Doubao Seed 2.0 Mini",
      "Doubao Seed 2.0 Lite",
      "DeepSeek V4 Flash",
      "DeepSeek V4.1 Flash",
      "DeepSeek V4.1 Flash 1017",
      "DeepSeek V4.1 Flash 1214",
      "DeepSeek V4.1 Flash Economy",
      "Doubao Seed Evolving",
      "Doubao Seed 2.0 Code",
      "Doubao Seed 2.0 Pro",
      "MiniMax M2.7",
      "MiniMax M3",
      "MiniMax M4",
      "GLM 5.2",
      "GLM 5.3",
      "GLM 5.3 Flash",
      "GLM 5.4",
      "Kimi K2.6",
      "Kimi K2.7 Code",
      "Kimi K2.8 Preview",
      "DeepSeek V4 Pro",
      "Kimi K3",
      "Kimi K3.1 Pro",
      "Doubao Embedding Vision",
      "Doubao Seedream 5.0 Lite",
      "Doubao Seedream 5.5",
      "Doubao Seedance 2.0",
      "Doubao Seedance 2.5",
      "Doubao Seed TTS 2.0",
      "Doubao Seed ASR 2.0",
    ],
    tiers: [
      {
        name: "Small",
        price: 40,
        firstMonthPrice: 9.9,
        secondMonthPrice: 9.9,
        period: "月",
        limit5h: "2,000 AFP",
        limitWeek: "7,000 AFP",
        limitMonth: "20,000 AFP",
        limit5hCount: 2000,
        limitWeekCount: 7000,
        limitMonthCount: 20000,
        notes: "首两月 ¥9.9（刊例 ¥40/月）；连续包季 ¥59.80/季（4.9折）、包年 ¥419.80/年（8.7折）；体验版本，仅供测试；不支持视频生成；视觉日额度 10,000 AFP（仅图片）；建议 1 个项目",
      },
      {
        name: "Medium",
        price: 200,
        firstMonthPrice: 49.9,
        secondMonthPrice: 49.9,
        period: "月",
        limit5h: "10,000 AFP",
        limitWeek: "35,000 AFP",
        limitMonth: "100,000 AFP",
        limit5hCount: 10000,
        limitWeekCount: 35000,
        limitMonthCount: 100000,
        notes: "首两月 ¥49.9（刊例 ¥200/月）；连续包季 ¥299.80/季（4.9折）、包年 ¥2,099.80/年（8.7折）；赠送 ArkClaw 轻量版；5× Small 用量；支持 Kimi K3 及视频生成；豆包搜索 500 次/月；视觉日额度 50,000 AFP；建议 1–2 个项目",
      },
      {
        name: "Large",
        price: 500,
        period: "月",
        limit5h: "25,000 AFP",
        limitWeek: "87,500 AFP",
        limitMonth: "250,000 AFP",
        limit5hCount: 25000,
        limitWeekCount: 87500,
        limitMonthCount: 250000,
        notes: "免费赠送 ArkClaw 轻量版；12.5× Small 用量；支持 Seedance 2.0 及 Kimi K3；豆包搜索 500 次/月；视觉日额度 125,000 AFP；建议 2+ 个项目",
      },
      {
        name: "Max",
        price: 1000,
        period: "月",
        limit5h: "50,000 AFP",
        limitWeek: "175,000 AFP",
        limitMonth: "500,000 AFP",
        limit5hCount: 50000,
        limitWeekCount: 175000,
        limitMonthCount: 500000,
        notes: "免费赠送 ArkClaw 轻量版；25× Small 用量；支持 Seedance 2.0 及 Kimi K3；豆包搜索 500 次/月；视觉日额度 250,000 AFP",
      },
    ],
    billingUnit: "积分制",
    tools: [
      "Claude Code",
      "TRAE",
      "Roo Code",
      "Codex CLI",
      "OpenCode",
      "Cline",
      "Kilo Code",
      "OpenClaw",
      "Cursor",
      "Hermes Agent",
    ],
    toolCount: 10,
    tags: ["AFP积分", "豆包搜索"],
  },
  {
    id: "huawei",
    company: "华为云",
    product: "码道（CodeArts Agent）",
    category: "国内大厂",
    links: { official: "https://codearts.huaweicloud.com/pricing" },
    logo: { src: "/logos/huawei.png", alt: "华为云" },
    notice:
      "个人版提供 5 档套餐，每日赠送积分仅当日有效且不结转。签到、新客赠送 300 积分与学生认证赠送 4,000 积分活动截至 2026-12-31。企业专业版定价 ¥198 每席每月，每席包含 2,000 积分。",
    models: [
      "智速模式",
      "GLM-5.2",
      "GLM-5.2-ArkTS-SPARK",
      "GLM-5.3-Flash",
      "Kimi-K3",
      "Kimi-K3.1-Pro",
      "DeepSeek-V4.1-Flash-1017",
      "OpenPangu-2.0-Flash",
      "OpenPangu-2.0-Pro",
      "OpenPangu-2.1-Pro",
    ],
    tiers: [
      {
        name: "体验版",
        price: 0,
        period: "月",
        limit5h: "-",
        limitMonth: "每日 50 积分",
        notes:
          "入门体验；无基础月积分池，每日赠 50 积分（当日有效）；可参与限时签到/活动",
      },
      {
        name: "轻享版",
        price: 39,
        period: "月",
        limit5h: "-",
        limitMonth: "800 积分 + 50/日",
        limitMonthCount: 800,
        requestEqMonth: 1143,
        notes: "个人轻享；800 基础积分/月 + 每日赠 50 积分（当日有效）",
      },
      {
        name: "畅享版",
        price: 98,
        period: "月",
        limit5h: "-",
        limitMonth: "2,000 积分 + 100/日",
        limitMonthCount: 2000,
        requestEqMonth: 2857,
        notes: "个人畅享；2,000 基础积分/月 + 每日赠 100 积分（当日有效）",
      },
      {
        name: "优享版",
        price: 198,
        period: "月",
        limit5h: "-",
        limitMonth: "4,000 积分 + 100/日",
        limitMonthCount: 4000,
        requestEqMonth: 5714,
        notes: "个人优享；4,000 基础积分/月 + 每日赠 100 积分（当日有效）",
      },
      {
        name: "尊享版",
        price: 898,
        period: "月",
        limit5h: "-",
        limitMonth: "18,000 积分 + 150/日",
        limitMonthCount: 18000,
        requestEqMonth: 25714,
        notes: "个人尊享；18,000 基础积分/月 + 每日赠 150 积分（当日有效）",
      },
    ],
    billingUnit: "积分制",
    tools: ["CodeArts Agent IDE", "码道 CLI", "JetBrains 插件", "VS Code 插件"],
    toolCount: 4,
    tags: ["积分制", "每日签到", "Agent Space"],
  },
  {
    id: "glm",
    company: "智谱华章",
    product: "GLM Coding Plan",
    category: "其他",
    links: {
      official: "https://www.bigmodel.cn/glm-coding",
      affiliate:
        "https://www.bigmodel.cn/invite?icode=Rb3Rtu6x3MJBF5gs2N%2BB2gZ3c5owLmCCcMQXWcJRS8E%3D",
    },
    logo: { src: "/logos/bigmodel.svg", alt: "智谱AI" },
    notice:
      "GLM Coding Plan 采用按 Token 消耗的积分制，个人版 Lite、Pro、Max 定价分别为 ¥118、¥538 和 ¥1,078 每月。周末全天按非高峰规则抵扣积分。存量 V1 用户到期前可按历史 V2 价格续订或升级，Lite、Pro、Max 分别为 ¥49、¥149 和 ¥469 每月，包季 9 折，包年 8 折。团队老套餐到期后可转为新版。官方说明见 https://docs.bigmodel.cn/cn/coding-plan/overview",
    models: ["GLM 5.4", "GLM 5.3", "GLM 5.3 Flash"],
    tiers: [
      {
        name: "Lite",
        price: 118,
        period: "月",
        limit5h: "2,000 积分",
        limitWeek: "10,000 积分/周",
        limitMonth: "40,000 积分",
        limitMonthTokens: 1_200_000_000,
        notes:
          "适合小型 Repo 轻量级迭代；逐步开放最新旗舰模型及功能；支持 ZCode、Claude Code 等 20+ 编程工具。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 150–300M Token/周（11/24–12/24 活动翻倍约 300–600M/周）。",
      },
      {
        name: "Pro",
        price: 538,
        period: "月",
        limit5h: "12,000 积分",
        limitWeek: "60,000 积分/周",
        limitMonth: "240,000 积分",
        limitMonthTokens: 7_204_000_000,
        notes:
          "适合中型 Repo 日常开发；6 倍 Lite 用量额度，含 Lite 全部权益；优先体验最新旗舰模型及功能，覆盖多款精选 MCP 工具，生成速度更快。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 900M–1.8B Token/周（11/24–12/24 活动翻倍约 1.8B–3.6B/周）。",
      },
      {
        name: "Max",
        price: 1078,
        period: "月",
        limit5h: "28,000 积分",
        limitWeek: "140,000 积分/周",
        limitMonth: "560,000 积分",
        limitMonthTokens: 16_808_000_000,
        notes:
          "适合高阶用户中大型 Repo 深度开发；14 倍 Lite 用量额度，含 Pro 全部权益；首发接入最新旗舰模型及功能，高峰期专属资源优先保障。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 2.1–4.2B Token/周（11/24–12/24 活动翻倍约 4.2B–8.4B/周）。",
      },
      {
        name: "标准席位",
        price: 598,
        period: "月",
        limit5h: "15,000 积分",
        limitWeek: "66,000 积分/周",
        limitMonth: "264,000 积分",
        limitMonthTokens: 7_924_000_000,
        notes:
          "适合中型 Repo 日常开发；2 席起购，年付 9 折，低至 ¥538.2/月。支持组织席位与权限统一管理、团队用量与研发效能看板、超额按量付费及预算控制、指定固定 IP 地址访问、集中式账单与发票管理；数据默认不用于模型训练。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 990M–2.0B Token/周（11/24–12/24 活动翻倍约 1.98B–3.96B/周）。",
      },
      {
        name: "高级席位",
        price: 1198,
        period: "月",
        limit5h: "35,000 积分",
        limitWeek: "155,000 积分/周",
        limitMonth: "620,000 积分",
        limitMonthTokens: 18_608_000_000,
        notes:
          "适合中大型 Repo 深度开发；2 席起购，年付 9 折，低至 ¥1,078.2/月。含标准席位全部权益；首发接入最新旗舰模型及功能，高峰期专属资源优先保障。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 2.3–4.7B Token/周（11/24–12/24 活动翻倍约 4.65B–9.30B/周）。",
      },
    ],
    billingUnit: "积分制",
    tools: ["ZCode", "Claude Code", "Kilo Code", "OpenClaw", "OpenCode", "TRAE", "CodeBuddy"],
    toolCount: 20,
    tags: ["GLM-5.4", "Flash 限时翻倍", "每周积分", "团队席位"],
  },
  {
    id: "zai-glm",
    company: "智谱华章",
    product: "GLM Plan（国际版）",
    category: "其他",
    links: {
      official: "https://z.ai/subscribe",
      affiliate: "https://z.ai/subscribe?ic=HA42AYOTXT",
    },
    logo: { src: "/logos/zai.svg", alt: "Z.ai" },
    notice:
      "非高峰时段调用享 5 折积分消耗，高峰时段为周一至周五 14:00 至 18:00 UTC+8。官方说明见 https://docs.z.ai/devpack/overview",
    models: ["GLM 5.4", "GLM 5.3", "GLM 5.3 Flash"],
    tiers: [
      {
        name: "Lite",
        price: 120.6,
        period: "月",
        limit5h: "2,000 积分",
        limitWeek: "10,000 积分/周",
        limitMonth: "40,000 积分",
        limitMonthTokens: 1_200_000_000,
        notes:
          "$18/月；适合小型 Repo 轻量级迭代，逐步开放最新旗舰模型及功能；支持 ZCode、Claude Code 等 20+ Agent 工具。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 150–300M Token/周（11/24–12/24 活动翻倍约 300–600M/周）。",
      },
      {
        name: "Pro",
        price: 536,
        period: "月",
        limit5h: "12,000 积分",
        limitWeek: "60,000 积分/周",
        limitMonth: "240,000 积分",
        limitMonthTokens: 7_204_000_000,
        notes:
          "$80/月；6 倍 Lite 用量，含 Lite 全部权益；适合中型 Repo 日常开发，含 Vision、Web Search、Web Reader、Zread 等 MCP 工具。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 900M–1.8B Token/周（11/24–12/24 活动翻倍约 1.8B–3.6B/周）。",
      },
      {
        name: "Max",
        price: 1125.6,
        period: "月",
        limit5h: "28,000 积分",
        limitWeek: "140,000 积分/周",
        limitMonth: "560,000 积分",
        limitMonthTokens: 16_808_000_000,
        notes:
          "$168/月；14 倍 Lite 用量，含 Pro 全部权益；适合中大型 Repo 深度开发，首发接入最新旗舰模型及功能，高峰期资源优先保障。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 2.1–4.2B Token/周（11/24–12/24 活动翻倍约 4.2B–8.4B/周）。",
      },
      {
        name: "Standard Seat",
        price: 589.6,
        period: "月",
        limit5h: "15,000 积分",
        limitWeek: "66,000 积分/周",
        limitMonth: "264,000 积分",
        limitMonthTokens: 7_924_000_000,
        notes:
          "$88/席/月；年付 9 折低至 $79.2/月（约 ¥530.6）。含席位与权限管理、团队分析看板、灵活用量计费、集中账单与发票及默认数据隐私。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 990M–2.0B Token/周（11/24–12/24 活动翻倍约 1.98B–3.96B/周）。",
      },
      {
        name: "Premium Seat",
        price: 1259.6,
        period: "月",
        limit5h: "35,000 积分",
        limitWeek: "155,000 积分/周",
        limitMonth: "620,000 积分",
        limitMonthTokens: 18_608_000_000,
        notes:
          "$188/席/月；年付 9 折低至 $169.2/月（约 ¥1133.6）。含 Standard Seat 全部权益，并优先接入新模型与功能、高峰期资源优先保障。以 GLM-5.3-Flash、96% 缓存命中率估算，常规约 2.3–4.7B Token/周（11/24–12/24 活动翻倍约 4.65B–9.30B/周）。",
      },
    ],
    billingUnit: "积分制",
    tools: ["ZCode", "Claude Code", "Kilo Code", "OpenClaw", "OpenCode", "TRAE", "CodeBuddy"],
    toolCount: 20,
    tags: ["GLM-5.4", "Flash 限时翻倍", "每周积分", "团队席位"],
  },
  {
    id: "kimi",
    company: "月之暗面",
    product: "Kimi Code Plan",
    category: "其他",
    links: {
      official: "https://www.kimi.com/membership/pricing",
      affiliate:
        "https://kimi-bot.com/activities/viral-referral/share?scenario=subscribe&from=share_poster&invitation_code=F9YGD5",
    },
    logo: { src: "/logos/kimi.png", alt: "Kimi" },
    notice:
      "新老套餐均已取消周限额，仅保留 5 小时滚动窗口和共享月度额度池。2026-12-22 上线的 K3.2 Flash 在 Plus 及以上档位开放 1M 上下文，新套餐 Go 不含 Kimi Code。以下 Token 额度按 K3.2 Flash 国内 API 标价比例，即输入 ¥2、输出 ¥8、缓存读取 ¥0.04 每百万 Token，结合 93% 缓存命中、6.7% 未缓存输入和 0.3% 输出的编码负载估算，月池约为 13.2 个 5 小时窗口，月 API 等值约 2.65 倍至 2.67 倍月费。老套餐 Allegretto ¥199 在 97% 缓存命中下实测约 388M Token 每 5 小时和 4.85B Token 每月。官方规则见 https://www.kimi.com/code/docs/kimi-code/membership 和 https://www.kimi.com/resources/kimi-k3-2-flash-pricing",
    models: [
      "Kimi K3.2 Flash",
      "Kimi K3.1 Pro",
      "Kimi K3.1 Pro Highspeed",
      "Kimi K3",
      "Kimi K2.7 Code",
      "Kimi K2.7 Code Highspeed",
    ],
    tiers: [
      {
        name: "Go",
        price: 49,
        period: "月",
        limit5h: "-",
        limitMonth: "~678M Token",
        limitMonthTokens: 677_500_000,
        notes:
          "¥49/月，包年 ¥468（折合 ¥39/月）；不含 Kimi Code；共享月度积分池按 Plus 0.5×（Agent 池基准倍率）估算 K3.2 Flash 用量",
      },
      {
        name: "Plus",
        price: 99,
        period: "月",
        limit5h: "~103M Token",
        limitWeek: "无周限额",
        limitMonth: "~1.36B Token",
        limitMonthTokens: 1_355_000_000,
        notes:
          "¥99/月，包年 ¥948（折合 ¥79/月）；含 Kimi Code 与 Agent Swarm；2× Agent 额度（Pro 的 0.5×）；K3.2 Flash 开放 1M 上下文，按 93% 缓存估算月 API 等值约 ¥264.5；K3.1 Pro 仅 256K",
      },
      {
        name: "Pro",
        price: 199,
        period: "月",
        limit5h: "~205M Token",
        limitWeek: "无周限额",
        limitMonth: "~2.71B Token",
        limitMonthTokens: 2_711_000_000,
        notes:
          "¥199/月，包年 ¥1,908（折合 ¥159/月）；含 Kimi Code、Goal 模式、一键部署 Kimi Claw；4× Agent 额度；K3.2 Flash 实测基准（93% 缓存估算月 API 等值约 ¥529，月池约 13.2 个 5h 窗口）；K3/K3.1 Pro 1M 与高速版",
      },
      {
        name: "Max",
        price: 699,
        period: "月",
        limit5h: "~719M Token",
        limitWeek: "无周限额",
        limitMonth: "~9.49B Token",
        limitMonthTokens: 9_487_000_000,
        notes:
          "¥699/月，包年 ¥6,708（折合 ¥559/月）；14× Agent 额度（Pro 的 3.5×），4 并发；K3.2 Flash 按 93% 缓存估算月 API 等值约 ¥1,852；Kimi Code 5h 滚动",
      },
      {
        name: "Ultra",
        price: 1399,
        period: "月",
        limit5h: "~1.44B Token",
        limitWeek: "无周限额",
        limitMonth: "~18.97B Token",
        limitMonthTokens: 18_974_000_000,
        notes:
          "¥1,399/月，包年 ¥13,428（折合 ¥1,119/月）；28× Agent 额度（Pro 的 7×），4 并发；K3.2 Flash 按 93% 缓存估算月 API 等值约 ¥3,703；定时/小组件各 25；100 项目、50GB 存储",
      },
    ],
    billingUnit: "Token计费",
    tools: [
      "Kimi Code CLI",
      "Kimi Code for VS Code",
      "Claude Code",
      "Roo Code",
      "OpenClaw",
      "Kimi Claw",
    ],
    toolCount: 6,
    tags: ["K3.2", "Kimi Code", "共享积分池", "包年最高省3360"],
  },
  {
    id: "xfyun",
    company: "科大讯飞",
    product: "星辰 Token Plan 个人版",
    category: "其他",
    links: {
      official: "https://maas.xfyun.cn/tokenPlan/subscription?ch=maas-cg-kol-120",
      affiliate: "https://maas.xfyun.cn/tokenPlan/subscription?ch=maas-cg-kol-120",
    },
    logo: { src: "/logos/xfyun.png", alt: "讯飞星辰" },
    notice:
      "星辰 Token Plan 个人版以统一凭证接入 9 款模型，支持包月、包季和包年。生效期内续购任意档位会顺延至下一周期，积分不叠加。不支持礼品卡支付，订阅生效后不支持退款。当前积分折扣为 Spark-X2.6 与 DeepSeek-V4.1-Flash-1214 享 5 折，DeepSeek-V4-Pro-0813、GLM-5.3、GLM-5.3-Flash、GLM-5.4、Kimi-K2.7-Code 与 Kimi-K3.1-Pro 享 7 折，MiniMax-M4 按原价计费。调用时须使用 Token Plan 专属 API Key 与接口地址 https://maas-token-api.cn-huabei-1.xf-yun.com/v2 。企业集采可联系 yanmeng6@iflytek.com，平台同时提供团队版与 Coding Plan。",
    models: [
      "Spark-X2.6",
      "DeepSeek-V4-Pro-0813",
      "DeepSeek-V4.1-Flash-1214",
      "GLM-5.3",
      "GLM-5.3-Flash",
      "GLM-5.4",
      "Kimi-K2.7-Code",
      "Kimi-K3.1-Pro",
      "MiniMax-M4",
    ],
    tiers: [
      {
        name: "日常版",
        price: 50,
        period: "月",
        limit5h: "-",
        limitMonth: "5,000 积分",
        limitMonthCount: 5000,
        notes: "日常办公、高性价比；5,000 积分/月；最高 100 万 TPM",
      },
      {
        name: "专业版",
        price: 200,
        period: "月",
        limit5h: "-",
        limitMonth: "20,000 积分",
        limitMonthCount: 20000,
        notes: "高频开发、量大放心；20,000 积分/月；最高 200 万 TPM",
      },
      {
        name: "不烧心版",
        price: 800,
        period: "月",
        limit5h: "-",
        limitMonth: "80,000 积分",
        limitMonthCount: 80000,
        notes: "重度使用；80,000 积分/月；最高 300 万 TPM",
      },
    ],
    billingUnit: "积分制",
    tools: ["Claude Code", "Cursor", "OpenClaw", "OpenCode"],
    toolCount: 4,
    tags: ["个人版", "9款旗舰模型", "限时积分折扣"],
  },
  {
    id: "xiaomi-mimo",
    company: "小米",
    product: "MiMo Token Plan",
    category: "国内大厂",
    links: {
      official: "https://platform.xiaomimimo.com/token-plan",
      affiliate: "https://platform.xiaomimimo.com?ref=SRTY5N",
    },
    logo: { src: "/logos/xiaomi.svg", alt: "小米" },
    notice:
      "MiMo Token Plan 提供个人版与团队版。个人版首购享 8.8 折且每账号限 1 次，折后 Lite 为 ¥34、Standard 为 ¥87、Pro 为 ¥289、Max 为 ¥579，团队版不参与首购优惠。个人版与团队版连续包年均享 8.8 折，不与首购优惠叠加。每日 00:00 至 08:00 UTC+8 非高峰时段按 0.8 倍消耗额度。TTS 语音模型限时免费，Pro 与 Max 档位限时开放 UltraSpeed 推理模型。支持以 ¥14.90 每月首次优惠价加购 MiMo Claw。邀请好友首单享 9 折并返实付 10%，Standard 与 Max 年费会员返现翻倍至 20%，双方注册各得 ¥10。",
    models: [
      "MiMo V2.6 Pro",
      "MiMo V2.6 Flash",
      "MiMo V2.6 全模态",
      "MiMo V2.6 语音",
      "MiMo TTS",
      "UltraSpeed（超高速旗舰推理模型）",
    ],
    tiers: [
      {
        name: "Lite",
        price: 39,
        firstMonthPrice: 34,
        period: "月",
        limit5h: "无 5 小时限额",
        limitWeek: "无周限额",
        limitMonth: "41 亿 Credits",
        requestEqMonth: 14_400,
        notes: "轻量体验；首购 ¥34/月（立减 ¥5）；夜间 0.8×；TTS 限时免费；加购 MiMo Claw ¥14.90/月",
      },
      {
        name: "Standard",
        price: 99,
        firstMonthPrice: 87,
        period: "月",
        limit5h: "无 5 小时限额",
        limitWeek: "无周限额",
        limitMonth: "110 亿 Credits",
        requestEqMonth: 38_600,
        notes: "日常办公；2.7× Lite；首购 ¥87/月（立减 ¥12）；夜间 0.8×；TTS 限时免费；加购 MiMo Claw ¥14.90/月",
      },
      {
        name: "Pro",
        price: 329,
        firstMonthPrice: 289,
        period: "月",
        limit5h: "无 5 小时限额",
        limitWeek: "无周限额",
        limitMonth: "380 亿 Credits",
        requestEqMonth: 133_300,
        notes: "专业开发；9.3× Lite；首购 ¥289/月（立减 ¥40）；含 UltraSpeed 极致速度；夜间 0.8×；TTS 限时免费",
      },
      {
        name: "Max",
        price: 659,
        firstMonthPrice: 579,
        period: "月",
        limit5h: "无 5 小时限额",
        limitWeek: "无周限额",
        limitMonth: "820 亿 Credits",
        requestEqMonth: 287_700,
        notes: "高强度开发；20× Lite；首购 ¥579/月（立减 ¥80）；含 UltraSpeed 极致速度；夜间 0.8×；TTS 限时免费",
      },
    ],
    billingUnit: "积分制",
    tools: [
      "MiMo Desktop",
      "MiMo Code",
      "OpenCode",
      "OpenClaw",
      "Claude Code",
      "Codex",
      "Hermes Agent",
      "Kilo Code",
      "Chatbox AI",
      "Cline",
      "Cherry Studio",
      "Qwen Code",
      "CodeBuddy",
    ],
    toolCount: 13,
    tags: ["V2.6", "夜间0.8×", "首购88折", "包年88折", "UltraSpeed", "TTS免费", "团队版NEW"],
  },
  {
    id: "minimax",
    company: "MiniMax",
    product: "MiniMax M Plan",
    category: "其他",
    links: {
      official: "https://www.minimax.cn/m-plan",
    },
    logo: { src: "/logos/minimax.svg", alt: "MiniMax" },
    notice:
      "MiniMax M Plan 支持连续包月与连续包年，包年费用约等于 10 个月价格。订阅额度按官网 API 标准价折算积分扣减，1,000 积分折合 ¥7。Go、Explore 与 Build 档位同时受 5 小时窗口与每周总量限制，Scale 档位不设 5 小时上限，仅限每周总量并包含高峰期优先保障与 API Key。每日 23:00 至次日 09:00 UTC+8 在 MiniMax Code 内调用语言模型按 0.5 倍扣减订阅额度，积分包及第三方工具接入不参与该优惠。详见 https://platform.minimax.cn/docs/m-plan/off-peak-offer",
    models: [
      "MiniMax M4",
      "MiniMax M3.1 Flash",
      "MiniMax H3",
      "MiniMax H3 Image",
      "MiniMax H3 Image Highspeed",
      "Speech 2.8 HD",
      "Speech 2.8 Turbo",
    ],
    tiers: [
      {
        name: "Go",
        price: 49,
        period: "月",
        limit5h: "1,500 积分",
        limitWeek: "45,000 积分",
        limitMonth: "180,000 积分",
        limit5hCount: 1_500,
        limitWeekCount: 45_000,
        limitMonthCount: 180_000,
        requestEqMonth: 10_000,
        notes: "基础额度；包年 ¥490；限 5h 与周用量，不含 H3 视频",
      },
      {
        name: "Explore",
        price: 119,
        period: "月",
        limit5h: "4,500 积分",
        limitWeek: "135,000 积分",
        limitMonth: "540,000 积分",
        limit5hCount: 4_500,
        limitWeekCount: 135_000,
        limitMonthCount: 540_000,
        requestEqMonth: 30_000,
        notes: "3× Go 用量；包年 ¥1,190；含 H3 视频（仅按周限额）",
      },
      {
        name: "Build",
        price: 469,
        period: "月",
        limit5h: "15,000 积分",
        limitWeek: "510,000 积分",
        limitMonth: "2,130,000 积分",
        limit5hCount: 15_000,
        limitWeekCount: 510_000,
        limitMonthCount: 2_130_000,
        requestEqMonth: 118_333,
        notes: "12× Go 用量；包年 ¥4,690；含 H3 视频",
      },
      {
        name: "Scale",
        price: 1299,
        period: "月",
        limit5h: "-",
        limitWeek: "1,485,000 积分",
        limitMonth: "5,940,000 积分",
        limitWeekCount: 1_485_000,
        limitMonthCount: 5_940_000,
        requestEqMonth: 330_000,
        notes: "33× Go 用量；包年 ¥12,990；不限 5h，含 H3 视频与高峰优先",
      },
    ],
    billingUnit: "积分制",
    tools: [
      "MiniMax Code",
      "Claude Code",
      "Codex",
      "Cursor",
      "OpenCode",
      "Hermes Agent",
      "OpenClaw",
    ],
    toolCount: 7,
    tags: ["M3.1", "H3", "闲时半价"],
  },
  {
    id: "step-plan",
    company: "阶跃星辰",
    product: "Step Plan",
    category: "其他",
    links: {
      official: "https://platform.stepfun.com/step-plan",
    },
    logo: { src: "/logos/stepfun.svg", alt: "阶跃星辰" },
    notice:
      "Step Plan 按 ¥1 折合 1,000,000 Credit 计费，额度按月发放且不结转。用户可在 studio.stepfun.com 额外使用相当于套餐 40% 的专属创作额度。工作日 09:00 至 12:00 与 14:00 至 18:00 为高峰时段，扣减倍率为低谷时段的 2 倍。Step 5 Preview 缓存命中输入价格为 ¥0.35 每百万 Token。Mini 档已停止新购，Max 档现为 ¥399 每月含 20,000M Credit，存量老用户订阅期内保留原价与原额度，到期后 15 天内可按原档回购。30 天有效加油包分为 ¥49 含 400M Credit 与 ¥99 含 1,600M Credit 两档。公告见 https://platform.stepfun.com/docs/zh/announcements/step-plan-tier-adjustment",
    models: [
      "Step 5",
      "Step 5 Preview",
      "Step 3.7 Flash",
      "Step 3.5 Flash",
      "Step 3.5 Flash 2603",
      "Step Router V1",
      "StepAudio 2.5 Realtime",
      "StepAudio 2.5 Chat",
      "StepAudio 2.5 TTS",
      "StepAudio 2.5 ASR",
    ],
    tiers: [
      {
        name: "Mini",
        price: 49,
        period: "月",
        limit5h: "-",
        limitMonth: "400M 积分",
        limitMonthTokens: 374_000_000,
        discontinuedForNewSales: true,
        notes:
          "2026-11-20 起停止新购；季付 ¥129、年付 ¥456；老用户订阅期内原价保留，自动续费及到期 15×24h 内回购仍适用",
      },
      {
        name: "Plus",
        price: 99,
        period: "月",
        limit5h: "-",
        limitMonth: "1,600M 积分",
        limitMonthTokens: 1_497_000_000,
        notes:
          "月付 ¥99 / 季付 ¥269 / 年付 ¥936；1,600M Credit/月（按 Step 5 Preview 低谷 1×、缓存 ¥0.35/M 及 95% 命中、98:2 读写比估算约 1.50B Token/月，高峰 2× 扣减折半）",
      },
      {
        name: "Pro",
        price: 199,
        period: "月",
        limit5h: "-",
        limitMonth: "8,000M 积分",
        limitMonthTokens: 7_485_000_000,
        notes:
          "月付 ¥199 / 季付 ¥539 / 年付 ¥1,860；8,000M Credit/月（5× Plus 额度，按 Step 5 Preview 低谷 1× 估算约 7.49B Token/月）",
      },
      {
        name: "Max",
        price: 399,
        period: "月",
        limit5h: "-",
        limitMonth: "20,000M 积分",
        limitMonthTokens: 18_712_000_000,
        notes:
          "月付 ¥399 / 季付 ¥1,129 / 年付 ¥4,266；20,000M Credit/月（2026-11-20 前已购旧 Max 保留 40,000M / ¥699）",
      },
    ],
    billingUnit: "积分制",
    tools: [
      "Step Code",
      "Claude Code",
      "Codex CLI",
      "OpenClaw",
      "OpenCode",
      "Cursor",
      "Cline",
      "Roo Code",
      "Kilo Code",
      "Zed",
      "Goose",
      "Hermes Agent",
      "Cherry Studio",
      "DeepSeek Harness",
      "WorkBuddy",
      "Pi",
      "Oh My Pi",
      "CodeGPT",
    ],
    toolCount: 18,
    tags: ["Step 5", "峰谷计费", "含季/年付"],
  },
  {
    id: "infini",
    company: "无问芯穹",
    product: "Infini Coding Plan",
    category: "其他",
    links: {
      official: "https://cloud.infini-ai.com/platform/ai",
      affiliate: "https://cloud.infini-ai.com/login?redirect=/genstudio/invitation&invite_code=BewkvUYk",
    },
    logo: { src: "/logos/infini.png", alt: "无问芯穹" },
    notice: "无问芯穹个人版 Coding Plan 已于 2026-06-26 停售，各档位不再开放新购。",
    models: ["DeepSeek V3.2", "DeepSeek V3.2 Thinking", "Kimi K2.5", "MiniMax M2.1", "MiniMax M2.5", "GLM 4.7", "GLM 5"],
    tiers: [
      {
        name: "Lite",
        price: 40,
        firstMonthPrice: 19.9,
        secondMonthPrice: 40,
        period: "月",
        limit5h: "1,000 次",
        limitMonth: "12,000 次",
        limit5hCount: 1000,
        limitWeekCount: 6000,
        limitMonthCount: 12000,
        discontinuedForNewSales: true,
        notes: "已停售；历史价格首次首月5折；邀请码 BewkvUYk",
      },
      {
        name: "Pro",
        price: 200,
        firstMonthPrice: 99.9,
        secondMonthPrice: 200,
        period: "月",
        limit5h: "5,000 次",
        limitMonth: "60,000 次",
        limit5hCount: 5000,
        limitWeekCount: 30000,
        limitMonthCount: 60000,
        discontinuedForNewSales: true,
        notes: "已停售；历史价格首次首月5折；邀请码 BewkvUYk",
      },
    ],
    billingUnit: "API请求",
    tools: ["Claude Code", "Cursor", "Roo Code", "Cline", "VS Code 插件"],
    toolCount: 5,
    tags: ["滑动窗口", "已停售"],
  },
  {
    id: "tencent",
    company: "腾讯云",
    product: "Hy Token Plan",
    category: "国内大厂",
    links: {
      official: "https://cloud.tencent.com/act/pro/tokenplan",
      affiliate: "https://cloud.tencent.com/act/pro/featured-202607?from=30161&cps_key=b1b782d9eb899c792b44ce3dccf79759#hytokenplan",
    },
    logo: { src: "/logos/tencentcloud.png", alt: "腾讯云" },
    notice:
      "腾讯云 Hy Token Plan 限时积分抵扣活动时间为 2026-12-21 12:00 至 2026-12-31 12:00 UTC+8，刊例价保持每月 ¥28、¥78、¥238 和 ¥468。积分按每百万 Token 区分输入、输出和缓存命中抵扣，官方不提供固定 Token 总量预估。Hy4 flash 输入为 8.8 积分每百万 Token，Hy4 输入为 60 积分每百万 Token。Hy3 将于 2026-12-30 下线。Hy Token Plan 与通用 Token Plan 共用 API Key。抵扣规则见 https://cloud.tencent.com/document/product/1823/133811 ，限时活动见 https://cloud.tencent.com/document/product/1823/140042",
    models: ["Hy4", "Hy4 flash", "Hy3", "hy3-preview", "hy3-202608"],
    tiers: [
      {
        name: "Lite - 体验套餐",
        price: 28,
        period: "月",
        limit5h: "-",
        limitMonth: "560 积分",
        limitMonthCount: 560,
        limitMonthTokens: 35_000_000,
        notes: "入门体验；560 积分/月；实际可用量随模型积分抵扣浮动",
      },
      {
        name: "Standard - 基础套餐",
        price: 78,
        period: "月",
        limit5h: "-",
        limitMonth: "1,560 积分",
        limitMonthCount: 1560,
        limitMonthTokens: 100_000_000,
        notes: "日常轻量开发；1,560 积分/月；实际可用量随模型积分抵扣浮动",
      },
      {
        name: "Pro - 进阶套餐",
        price: 238,
        period: "月",
        limit5h: "-",
        limitMonth: "4,760 积分",
        limitMonthCount: 4760,
        limitMonthTokens: 320_000_000,
        notes: "高频开发；4,760 积分/月；实际可用量随模型积分抵扣浮动",
      },
      {
        name: "Max - 专业套餐",
        price: 468,
        period: "月",
        limit5h: "-",
        limitMonth: "9,360 积分",
        limitMonthCount: 9360,
        limitMonthTokens: 650_000_000,
        notes: "重度开发；9,360 积分/月；实际可用量随模型积分抵扣浮动",
      },
    ],
    billingUnit: "积分制",
    tools: [
      "OpenClaw",
      "Claude Code",
      "OpenCode",
      "Cline",
      "Cursor",
      "Kilo Code",
      "Codex CLI",
    ],
    toolCount: 7,
    tags: ["Hy4", "Hy3", "积分抵扣"],
  },
  {
    id: "tencent-general",
    company: "腾讯云",
    product: "通用 Token Plan",
    category: "国内大厂",
    links: {
      official: "https://cloud.tencent.com/act/pro/tokenplan",
      affiliate: "https://cloud.tencent.com/act/pro/featured-202607?from=30161&cps_key=b1b782d9eb899c792b44ce3dccf79759#hytokenplan",
    },
    logo: { src: "/logos/tencentcloud.png", alt: "腾讯云" },
    notice:
      "腾讯云通用 Token Plan 限时积分抵扣活动时间为 2026-12-21 12:00 至 2026-12-31 12:00 UTC+8，刊例价保持每月 ¥39、¥99、¥299 和 ¥599。活动期间每百万 Token 的输入、输出与缓存命中积分分别为：GLM-5.4 享 6.5 折为 104、364 和 26；GLM-5.3-Flash 享 4 折为 6.4、22.4 和 1.84；Kimi K3.1 Pro 享 5.5 折为 143、748 和 14.3；Kimi K2.7 Code 享 8.5 折为 110.5、459 和 22.1。DeepSeek-V4-Pro 全天统一费率。Hy3 将于 2026-12-30 下线，Kimi K2.7 Code 将于 2027-01-07 下线。本套餐与 Hy Token Plan 共用 API Key。抵扣规则见 https://cloud.tencent.com/document/product/1823/133811 ，限时活动见 https://cloud.tencent.com/document/product/1823/140042",
    models: [
      "Hy4",
      "Hy4 flash",
      "Hy3",
      "DeepSeek-V4-Pro",
      "DeepSeek-V4.1-Flash-1017",
      "GLM-5.4",
      "GLM-5.3",
      "GLM-5.3-Flash",
      "Kimi K3.1 Pro",
      "Kimi K3",
      "Kimi K2.7 Code",
      "MiniMax-M4",
      "MiniMax-M3.1-Flash",
      "Step 5",
    ],
    tiers: [
      {
        name: "Lite",
        price: 39,
        period: "月",
        limit5h: "-",
        limitMonth: "780 积分",
        limitMonthCount: 780,
        notes: "780 积分/月；按所选模型积分抵扣扣减，不设固定 token 预估",
      },
      {
        name: "Standard",
        price: 99,
        period: "月",
        limit5h: "-",
        limitMonth: "1,980 积分",
        limitMonthCount: 1980,
        notes: "1,980 积分/月；按所选模型积分抵扣扣减，不设固定 token 预估",
      },
      {
        name: "Pro",
        price: 299,
        period: "月",
        limit5h: "-",
        limitMonth: "5,980 积分",
        limitMonthCount: 5980,
        notes: "5,980 积分/月；按所选模型积分抵扣扣减，不设固定 token 预估",
      },
      {
        name: "Max",
        price: 599,
        period: "月",
        limit5h: "-",
        limitMonth: "11,980 积分",
        limitMonthCount: 11980,
        notes: "11,980 积分/月；按所选模型积分抵扣扣减，不设固定 token 预估",
      },
    ],
    billingUnit: "积分制",
    tools: [
      "OpenClaw",
      "Claude Code",
      "OpenCode",
      "Cline",
      "Cursor",
      "Kilo Code",
      "Codex CLI",
    ],
    toolCount: 7,
    tags: ["混元 + 第三方模型", "积分抵扣", "12-21限时抵扣"],
  },
  {
    id: "scnet",
    company: "中科曙光",
    product: "超算互联网 Plan",
    category: "其他",
    links: { official: "https://www.scnet.cn/ui/console/index.html#/llm/token-plan" },
    logo: { src: "/logos/scnet.png", alt: "超算互联网" },
    notice:
      "超算互联网年终活动截至 2026-12-31，四档活动价分别为 ¥27、¥106、¥278 和 ¥821。DeepSeek 系列模型费率低于 5 折，Auto 路由下的 GLM-5.3-Flash 每日 21:00 至次日 09:00 UTC+8 免费调用。使用时须配置 sk-tp- 前缀专属 API Key，仅限交互式场景，额度用尽即停且不支持退订。活动页见 https://www.scnet.cn/home/subject/maas/index.html ，文档见 https://www.scnet.cn/help/docs/mainsite/maas/plans/token-plan.html",
    models: [
      "GLM-5.4",
      "GLM-5.3",
      "GLM-5.3-Flash",
      "GLM 5.2",
      "GLM 5.1",
      "GLM 5",
      "Kimi-K3.1-Pro",
      "Kimi K3",
      "Kimi K2.7 Code",
      "Kimi K2.6",
      "Kimi K2.5",
      "DeepSeek-V4.1-Flash-1214",
      "DeepSeek-V4.1-Flash-1017",
      "DeepSeek-V4.1-Flash",
      "DeepSeek-V4-Flash-0731",
      "DeepSeek-V4-Pro-0813",
      "DeepSeek V4 Flash",
      "DeepSeek V3.2",
      "Qwen3.8-Max",
      "Qwen3.8-Flash",
      "MiniMax-M4",
      "MiniMax M3",
      "MiniMax M2.7",
      "MiniMax M2.5",
    ],
    tiers: [
      {
        name: "基础版",
        price: 50,
        firstMonthPrice: 27,
        period: "月",
        limit5h: "-",
        limitMonth: "60,000 积分",
        limitMonthTokens: 13_039_939,
        notes: "入门优选，适合个人项目集成与 AI 助手；含 OpenClaw 2核4G 实例免费使用。",
      },
      {
        name: "标准版",
        price: 185,
        firstMonthPrice: 106,
        period: "月",
        limit5h: "-",
        limitMonth: "240,000 积分",
        limitMonthTokens: 52_159_757,
        notes: "适合日常 AI 办公和轻量开发，可用于批量文件处理、Demo 制作与自动化工作流。",
      },
      {
        name: "高级版",
        price: 440,
        firstMonthPrice: 278,
        period: "月",
        limit5h: "-",
        limitMonth: "600,000 积分",
        limitMonthTokens: 130_399_392,
        notes: "适合高频 AI 开发、多仓库并行、代码重构与 Agent 编排。",
      },
      {
        name: "旗舰版",
        price: 1274,
        firstMonthPrice: 821,
        period: "月",
        limit5h: "-",
        limitMonth: "1,800,000 积分",
        limitMonthTokens: 391_198_177,
        notes: "极致额度加持，适合深度 AI 开发。",
      },
    ],
    billingUnit: "积分制",
    tools: ["OpenClaw", "Claude Code", "OpenCode", "Cursor", "Codex", "Cline", "Roo Code"],
    toolCount: 7,
    tags: ["独立 API Key"],
  },
  {
    id: "jdcloud",
    company: "京东云",
    product: "京东云 Token Plan",
    category: "其他",
    links: { official: "https://www.jdcloud.com/cn/products/tokenplan" },
    logo: { src: "/logos/jd.png", alt: "京东" },
    models: [
      "GLM 5.2",
      "GLM 5.1",
      "Kimi K2.6",
      "MiniMax M3",
      "DeepSeek V4 Flash",
      "DeepSeek V4 Pro",
    ],
    tiers: [
      {
        name: "Lite 个人",
        price: 69,
        firstMonthPrice: 55.2,
        secondMonthPrice: 55.2,
        period: "月",
        limit5h: "-",
        limitMonth: "17,250 Credits",
        requestEqMonth: 3_920,
        notes: "限时 8 折 ¥55.2/月（原价 ¥69）；个人版每日限量发售；17,250 Credits/月",
      },
      {
        name: "Standard 个人",
        price: 199,
        firstMonthPrice: 159.2,
        secondMonthPrice: 159.2,
        period: "月",
        limit5h: "-",
        limitMonth: "49,750 Credits",
        requestEqMonth: 11_307,
        notes: "限时 8 折 ¥159.2/月（原价 ¥199）；个人版每日限量发售；49,750 Credits/月",
      },
      {
        name: "Pro 个人",
        price: 599,
        firstMonthPrice: 479.2,
        secondMonthPrice: 479.2,
        period: "月",
        limit5h: "-",
        limitMonth: "149,750 Credits",
        requestEqMonth: 34_034,
        notes: "限时 8 折 ¥479.2/月（原价 ¥599）；个人版每日限量发售；149,750 Credits/月",
      },
      {
        name: "Max 个人",
        price: 999,
        firstMonthPrice: 799.2,
        secondMonthPrice: 799.2,
        period: "月",
        limit5h: "-",
        limitMonth: "249,750 Credits",
        requestEqMonth: 56_761,
        notes: "限时 8 折 ¥799.2/月（原价 ¥999）；个人版每日限量发售；249,750 Credits/月",
      },
      {
        name: "Lite 企业",
        price: 207,
        firstMonthPrice: 124.2,
        secondMonthPrice: 124.2,
        period: "月",
        limit5h: "-",
        limitMonth: "34,500 Credits/席",
        requestEqMonth: 7_841,
        notes: "限时 6 折 ¥124.2/席/月（原价 ¥207）；灰度开放，申请后约 3 个工作日开通；34,500 Credits/席/月",
      },
      {
        name: "Standard 企业",
        price: 597,
        firstMonthPrice: 358.2,
        secondMonthPrice: 358.2,
        period: "月",
        limit5h: "-",
        limitMonth: "99,500 Credits/席",
        requestEqMonth: 22_614,
        notes: "限时 6 折 ¥358.2/席/月（原价 ¥597）；灰度开放；99,500 Credits/席/月",
      },
      {
        name: "Pro 企业",
        price: 1_797,
        firstMonthPrice: 1_078.2,
        secondMonthPrice: 1_078.2,
        period: "月",
        limit5h: "-",
        limitMonth: "299,500 Credits/席",
        requestEqMonth: 68_068,
        notes: "限时 6 折 ¥1,078.2/席/月（原价 ¥1,797）；灰度开放；299,500 Credits/席/月",
      },
      {
        name: "Max 企业",
        price: 2_997,
        firstMonthPrice: 1_798.2,
        secondMonthPrice: 1_798.2,
        period: "月",
        limit5h: "-",
        limitMonth: "499,500 Credits/席",
        requestEqMonth: 113_523,
        notes: "限时 6 折 ¥1,798.2/席/月（原价 ¥2,997）；灰度开放；499,500 Credits/席/月",
      },
    ],
    billingUnit: "积分制",
    tools: ["Claude Code", "Cursor", "OpenCode", "OpenClaw", "Roo Code", "Cline"],
    toolCount: 6,
    tags: ["Credits积分", "双协议"],
  },
  {
    id: "baidu",
    company: "百度",
    product: "千帆 Token Plan",
    category: "国内大厂",
    links: {
      official: "https://cloud.baidu.com/product/codingplan.html",
      affiliate:
        "https://cloud.baidu.com/product-s/qianfan_home/qianfan_invite?code=7ZY2CINE",
    },
    logo: { src: "/logos/yiyan.png", alt: "文心一言" },
    models: [
      "DeepSeek V4.1 Flash",
      "DeepSeek V4 Pro 0813",
      "GLM 5.3",
      "GLM 5.3 Flash",
      "Kimi K2",
    ],
    tiers: [
      {
        name: "Mini",
        price: 9.9,
        firstMonthPrice: 4.9,
        period: "月",
        limit5h: "-",
        limitWeek: "限时取消 7 天限额",
        limitMonth: "1,400 积分",
        limitMonthTokens: 10_000_000,
        notes: "限时5折 ¥4.9（原价 ¥9.9）；1,400 积分/月；限时取消 7 天限额；续费享 6 折",
      },
      {
        name: "Lite",
        price: 40,
        firstMonthPrice: 19.9,
        period: "月",
        limit5h: "-",
        limitWeek: "限时取消 7 天限额",
        limitMonth: "11,500 积分",
        limitMonthTokens: Math.round((11_500 * 10_000_000) / 1_400),
        notes:
          "双12·首月5折 ¥19.9（原价 ¥40）；11,500 积分/月（已加赠 74%）；限时取消 7 天限额；比价按 Mini 档积分→Token 折算，约 8,214 万 Token 等价",
      },
      {
        name: "Standard",
        price: 49.9,
        period: "月",
        limit5h: "-",
        limitWeek: "限时取消 7 天限额",
        limitMonth: "23,760 积分",
        limitMonthTokens: Math.round((23_760 * 10_000_000) / 1_400),
        notes:
          "上新 ¥49.9/月；23,760 积分/月（已加赠 8%）；限时取消 7 天限额；比价按 Mini 档折算，约 1.70 亿 Token 等价",
      },
      {
        name: "Pro",
        price: 200,
        firstMonthPrice: 99.9,
        period: "月",
        limit5h: "-",
        limitWeek: "限时取消 7 天限额",
        limitMonth: "49,500 积分",
        limitMonthTokens: Math.round((49_500 * 10_000_000) / 1_400),
        notes:
          "双12·首月5折 ¥99.9（原价 ¥200）；49,500 积分/月（已加赠 10%）；限时取消 7 天限额；比价按 Mini 折算，约 3.54 亿 Token 等价",
      },
      {
        name: "Max",
        price: 600,
        firstMonthPrice: 299.9,
        period: "月",
        limit5h: "-",
        limitWeek: "限时取消 7 天限额",
        limitMonth: "184,800 积分",
        limitMonthTokens: Math.round((184_800 * 10_000_000) / 1_400),
        notes:
          "双12·首月5折 ¥299.9（原价 ¥600）；184,800 积分/月（已加赠 12%）；限时取消 7 天限额；比价按 Mini 折算，约 13.2 亿 Token 等价",
      },
    ],
    billingUnit: "积分制",
    tools: [
      "OpenClaw",
      "Claude Code",
      "OpenCode",
      "Cursor",
      "Windsurf",
      "Cline",
      "CodeX",
      "Qwen Code",
      "Cherry Studio",
      "Kilo CLI",
      "Kilo Code",
      "cc-switch",
      "Hermes Agent",
    ],
    toolCount: 13,
    tags: ["双模式计费", "首购半价", "闲时2折", "取消7天限额"],
    notice:
      "百度千帆 Token Plan 支持积分制与 Token 制双轨计费并可相互迁移，目前限时取消 7 天限额与三层限流。DeepSeek-V4.1-Flash、DeepSeek-V4-Pro-0813 与 GLM-5.3 在每日 22:00 至次日 08:00 UTC+8 闲时按 2 折计费。新客首购享 5 折最低 ¥4.9 起，最高加赠 74% 积分，续费享 6 折。",
  },
  {
    id: "moorethreads",
    company: "摩尔线程",
    product: "AI Coding Plan",
    category: "其他",
    links: { official: "https://code.mthreads.com" },
    logo: { src: "/logos/moorethreads.svg", alt: "摩尔线程" },
    models: ["GLM 4.7"],
    tiers: [
      {
        name: "Free Trial",
        price: 0,
        period: "月",
        limit5h: "~40 次对话",
        limit5hCount: 40,
        isFirstMonthOnly: true,
        notes: "约 Claude Pro 用量；领取日起 30 天内有效；高峰期可能排队",
      },
      {
        name: "Lite Plan",
        price: 120,
        period: "季",
        limit5h: "~120 次对话",
        limit5hCount: 120,
        countsPrompts: true,
        notes: "约 Claude Pro 3 倍；订阅期享最新模型更新；月均 ¥40",
      },
      {
        name: "Pro Plan",
        price: 600,
        period: "季",
        limit5h: "~600 次对话",
        limit5hCount: 600,
        countsPrompts: true,
        notes: "约 Claude Max(5x) 3 倍；生成更快、响应速度保障；月均 ¥200",
      },
      {
        name: "Max Plan",
        price: 1200,
        period: "季",
        limit5h: "~2,400 次对话",
        limit5hCount: 2400,
        countsPrompts: true,
        notes: "约 Claude Max(20x) 3 倍；峰值优先、可抢先体验新功能；月均 ¥400",
      },
    ],
    billingUnit: "按量计费",
    tools: ["Claude Code", "OpenCode", "Cursor", "Cline", "Roo Code", "Kilo Code"],
    toolCount: 6,
    tags: ["GLM-4.7", "5小时额度", "30天试用"],
  },
  {
    id: "ucloud",
    company: "UCloud 优刻得",
    product: "优云智算 Agent Plan",
    category: "国内大厂",
    links: {
      official: "https://www.compshare.cn/coding-plan",
      affiliate: "https://passport.compshare.cn/register?referral_code=7KuMSzfdofaEKUvaTYql35",
    },
    logo: { src: "/logos/ucloud.png", alt: "UCloud" },
    models: [
      "GLM 5.2",
      "GLM 5.1",
      "Kimi K2.6",
      "MiniMax M2.7",
      "DeepSeek V3.2",
      "DeepSeek V4 Flash",
    ],
    tiers: [
      {
        name: "Mini",
        price: 49,
        period: "月",
        limit5h: "~300 次",
        limitWeek: "~750 次",
        limitMonth: "~1,900 次",
        limit5hCount: 300,
        limitWeekCount: 750,
        limitMonthCount: 1900,
        notes: "适合初步接触 AI、低频体验；覆盖 MiniMax、GLM、Kimi 等主流模型，不同模型调用倍率不同",
      },
      {
        name: "Lite",
        price: 99,
        period: "月",
        limit5h: "~600 次",
        limitWeek: "~1,500 次",
        limitMonth: "~3,800 次",
        limit5hCount: 600,
        limitWeekCount: 1500,
        limitMonthCount: 3800,
        notes: "适合入门用户，每日少量任务；覆盖 MiniMax、GLM、Kimi 等主流模型，不同模型调用倍率不同",
      },
      {
        name: "Basic",
        price: 199,
        period: "月",
        limit5h: "~1,200 次",
        limitWeek: "~3,000 次",
        limitMonth: "~7,600 次",
        limit5hCount: 1200,
        limitWeekCount: 3000,
        limitMonthCount: 7600,
        notes: "适合日常使用，满足基础 Agent 需求；覆盖 MiniMax、GLM、Kimi 等主流模型，不同模型调用倍率不同",
      },
      {
        name: "Pro",
        price: 499,
        period: "月",
        limit5h: "~3,000 次",
        limitWeek: "~7,500 次",
        limitMonth: "~19,000 次",
        limit5hCount: 3000,
        limitWeekCount: 7500,
        limitMonthCount: 19000,
        notes: "适合高阶用户使用，满足复杂开发任务需求；覆盖 MiniMax、GLM、Kimi 等主流模型，不同模型调用倍率不同",
      },
      {
        name: "Max",
        price: 799,
        period: "月",
        limit5h: "~4,800 次",
        limitWeek: "~12,000 次",
        limitMonth: "~31,000 次",
        limit5hCount: 4800,
        limitWeekCount: 12000,
        limitMonthCount: 31000,
        notes: "适合高阶用户使用，满足复杂开发任务需求；覆盖 MiniMax、GLM、Kimi 等主流模型，不同模型调用倍率不同",
      },
      {
        name: "Ultra",
        price: 999,
        period: "月",
        limit5h: "~6,000 次",
        limitWeek: "~15,000 次",
        limitMonth: "~39,000 次",
        limit5hCount: 6000,
        limitWeekCount: 15000,
        limitMonthCount: 39000,
        notes: "适合高阶用户使用，满足复杂开发任务需求；覆盖 MiniMax、GLM、Kimi 等主流模型，不同模型调用倍率不同",
      },
    ],
    billingUnit: "请求次数",
    tools: ["Claude Code", "OpenClaw", "Hermes Agent", "主流 AI 编程工具"],
    toolCount: 4,
    tags: [],
  },
  {
    id: "opencode-go",
    company: "Anomaly",
    product: "OpenCode Go",
    category: "其他",
    links: {
      official: "https://opencode.ai/go",
      affiliate: "https://opencode.ai/go?ref=KZCWENKJQ4",
    },
    logo: { src: "/logos/opencode.svg", alt: "OpenCode" },
    notice:
      "OpenCode Go 提供三档订阅，分别为 Go $10 每月、Go Plus $40 每月与 Go Teams $20 每人每月。各模型设独立美元额度上限，按 5 小时窗口 20%、每周 50% 与每月 100% 计算。达到限额后可继续使用免费模型或开启 Extra Usage 按量付费。Go 与 Go Plus 仅限个人单人使用，Go Teams 为每位成员提供独立额度。",
    models: [
      "Grok 4.7",
      "GLM-5.3-Flash",
      "GLM-5.3",
      "GLM-5.3 Fast",
      "GPT 6 Luna",
      "GPT 5.6 Luna",
      "Claude Haiku 5.5",
      "Gemini 4 Argon",
      "Kimi K3.2 Flash",
      "Kimi K3.1 Pro",
      "Kimi K3.1 Pro Fast",
      "Kimi K3",
      "Kimi K2.7 Code",
      "LongCat-2.5",
      "Step 5",
      "Beam Free",
      "Iceman Contributor Free",
      "SubQ Savant 1.4 Free",
      "MiMo-V2.6-Flash",
      "MiMo-V2.6-Pro",
      "MiniMax M4",
      "MiniMax M3.1 Flash",
      "MiniMax M3",
      "Muse Ember 1.1",
      "Muse Spark 1.3 Contributor",
      "Muse Spark 1.2 Contributor",
      "Qwen4 Max",
      "Qwen3.8 Max",
      "Qwen3.8 Flash",
      "Qwen3.7 Plus",
      "DeepSeek V4.1 Flash",
      "DeepSeek V4.1 Flash 1214",
      "DeepSeek V4.1 Flash 1214 Fast",
      "DeepSeek V4 Pro",
      "Hy4",
      "Hy4 flash",
    ],
    tiers: [
      {
        name: "Go",
        price: 67,
        period: "月",
        limit5h: "$12",
        limitWeek: "~518M Token",
        limitMonth: "$60",
        limitMonthTokens: 1_035_750_000,
        notes:
          "$10/月；GLM-5.3-Flash 示例 $12/$30/$60；四款主力 Token 均值约 208M/5h、518M/周、1.04B/月；Beam/Iceman 限时免费",
      },
      {
        name: "Go Plus",
        price: 268,
        period: "月",
        limit5h: "$36",
        limitWeek: "~1.69B Token",
        limitMonth: "$180",
        limitMonthTokens: 3_380_000_000,
        notes:
          "$40/月；Go 的 3× 美元上限；GLM-5.3-Flash 示例 $36/$90/$180；四款主力 Token 均值约 676M/5h、1.69B/周、3.38B/月",
      },
      {
        name: "Go Teams",
        price: 134,
        period: "月",
        limit5h: "$13",
        limitWeek: "$32.5",
        limitMonth: "$65",
        limitMonthTokens: 1_923_000_000,
        notes:
          "$20/成员/月；每成员各模型较 Go +$5（示例 GLM-5.3-Flash $13/$32.5/$65）；Extra Usage 默认开启；不含 Service Account",
      },
    ],
    billingUnit: "按量计费",
    tools: [
      "OpenCode",
      "Claude Code",
      "Codex",
      "Hermes",
      "ZCode",
      "Pi",
      "jcode",
      "Kilo Code CLI",
      "Cursor",
      "Cline",
      "Roo Code",
    ],
    toolCount: 11,
    tags: ["美元用量", "Go Plus", "Go Teams", "开源模型"],
  },
  {
    id: "opendesign",
    company: "源智未来",
    product: "OpenDesign Go",
    category: "其他",
    links: {
      official:
        "https://go.opendesign.cn/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_007_cn&ref=2826dc70a4fd4930a989e08c3920a586",
      affiliate:
        "https://go.opendesign.cn/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_007_cn&ref=2826dc70a4fd4930a989e08c3920a586",
    },
    logo: { src: "/logos/opendesign.svg", alt: "OpenDesign" },
    notice:
      "通过专属链接订阅赠送重置卡，邀请好友订阅双方各得 1 张重置卡。年终活动月付低至 4 折，年付方案不自动续费。开放平台接口地址为 https://api.opendesign.cn/v1",
    models: [
      "DeepSeek V4.1 Flash 1214",
      "DeepSeek V4.1 Flash Eco",
      "DeepSeek V4 Pro",
      "DeepSeek V4 Flash",
      "GLM-5.4",
      "GLM-5.3 Flash",
      "GLM-5.3 Flash-X",
      "Kimi K2.7 Code",
      "Kimi K3.1 Pro",
      "Kimi K3",
      "Hunyuan Hy4",
      "Hunyuan Hy4 Flash",
      "MiMo V2.6 Pro",
      "MiMo V2.6 Flash",
      "Qwen4 Max",
      "MiniMax M3.1 Flash",
      "MiniMax M4",
      "Seedream 5.5",
      "Seedream 5.0 Pro",
      "Seedance 2.6",
      "Seedance 2.5",
      "MAGI-2",
      "BytePlus Seed Speech 2.0",
      "Tripo 3.0",
    ],
    tiers: [
      {
        name: "Free",
        price: 0,
        period: "月",
        limit5h: "-",
        limitMonth: "-",
        isFirstMonthOnly: true,
        notes:
          "开源桌面端永久免费（Apache-2.0）；可接本地 Claude Code / Codex 等，或 BYOK 直连厂商 API，不走 OpenDesign 托管额度",
      },
      {
        name: "Go",
        price: 67,
        firstMonthPrice: 47,
        period: "月",
        limit5h: "5 小时滚动",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 ¥1481",
        requestEqMonth: 1_067_600,
        notes:
          "入门与原型：Coding Plan 额度最高 ¥1481/月（DeepSeek V4.1 Flash Eco 等）；24 款文本模型；10 路文本并发；共享工作区无限邀请成员",
      },
      {
        name: "Go Plus",
        price: 133,
        firstMonthPrice: 93,
        period: "月",
        limit5h: "5 小时滚动",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 ¥2103",
        requestEqMonth: 1_419_200,
        notes:
          "日常视觉与配图：Coding Plan 最高 ¥1970/月 + 会员赠送 ¥133/月；36 款国内备案模型（含 Seedream 5.5、Seedance 2.6 等）；20 路文本并发",
      },
      {
        name: "Go Pro",
        price: 667,
        firstMonthPrice: 400,
        period: "月",
        limit5h: "5 小时滚动",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 ¥5244",
        requestEqMonth: 693_200,
        notes:
          "高频创作：5 款旗舰 14 天无限用（普通队列）；Coding Plan 最高 ¥4444/月 + 赠送 ¥800/月；36 款模型含 1K 生图与视频；30 路文本并发",
      },
      {
        name: "Go Max",
        price: 1334,
        firstMonthPrice: 667,
        period: "月",
        limit5h: "5 小时滚动",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 ¥9408",
        requestEqMonth: 1_155_000,
        notes:
          "进阶商用：5 款旗舰 30 天无限用（快速队列，含 2K Seedream / 1080p·10s MAGI-2）；Coding Plan 最高 ¥7407/月 + 赠送 ¥2001/月；50 路文本并发",
      },
      {
        name: "Go Ultra",
        price: 3335,
        firstMonthPrice: 1334,
        period: "月",
        limit5h: "5 小时滚动",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 ¥21143",
        requestEqMonth: 2_569_000,
        notes:
          "旗舰顶配：5 款旗舰 90 天无限用（快速队列）；Coding Plan 最高 ¥16474/月 + 赠送 ¥4669/月；4K 多模态量产；60 路文本并发；另有 ¥2001 / ¥2668 额度档可选",
      },
    ],
    billingUnit: "按量计费",
    tools: [
      "OpenDesign",
      "Claude Code",
      "Codex",
      "Cursor",
      "Gemini CLI",
      "OpenCode",
      "OpenClaw",
      "Hermes Agent",
      "Grok Build",
      "cc-switch",
      "DSH",
    ],
    toolCount: 11,
    tags: ["送重置卡", "国内备案", "共享工作区", "BYOK", "年终特惠"],
  },
  {
    id: "opendesign-intl",
    company: "源智未来",
    product: "OpenDesign Go（国际）",
    category: "其他",
    links: {
      official:
        "https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_007&ref=7d6f619bf39141618e25a078c27b85c1",
      affiliate:
        "https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_007&ref=7d6f619bf39141618e25a078c27b85c1",
    },
    logo: { src: "/logos/opendesign.svg", alt: "OpenDesign" },
    notice:
      "OpenDesign 国际站入口为 go.open-design.ai，通过专属链接订阅赠送 1 张重置卡。全档位首月享 8 折，Go 为 $8，Go Plus 为 $16，Go Pro 为 $80，Go Max 为 $160。国际站接口地址为 https://amr-link.open-design.ai/v1",
    models: [
      "MiniMax M4",
      "GLM-5.4",
      "Hunyuan 4 Flash",
      "Hunyuan 4 Preview",
      "DeepSeek V4.1 Flash",
      "DeepSeek V4.1 Flash Eco",
      "DeepSeek V4 Pro",
      "DeepSeek V4 Flash",
      "DeepSeek V4 Flash Vision Exp",
      "GLM-5.3 Flash-X",
      "GLM-5.3 Flash",
      "Kimi K3.1 Pro",
      "Kimi K3",
      "Kimi K2.7 Code",
      "MiMo V2.6 Pro",
      "MiMo V2.6 Flash",
      "MiniMax M3.1 Flash",
      "Claude Fable 5.2",
      "Claude Fable 5.1",
      "Claude Opus 5.5",
      "Claude Sonnet 5.5",
      "Claude Haiku 5.5",
      "GPT-6.2 Astra",
      "GPT-6 Astra",
      "GPT-6.2 Sol",
      "GPT-6 Sol",
      "GPT-6.1 Terra",
      "GPT-6 Luna",
      "Gemini 4 Neon",
      "Gemini 4 Carbon",
      "Gemini 4 Hydrogen",
      "Gemini 4 Argon",
      "Gemini 3.8 Flash",
      "Grok 4.7",
      "Muse Ember",
      "Muse Spark 1.3",
      "Muse Wonder",
      "Magi-2",
      "HappyWan",
      "Seedream 5.0",
      "Nano Banana 2",
      "GPT Image 2",
    ],
    tiers: [
      {
        name: "Free",
        price: 0,
        period: "月",
        limit5h: "-",
        limitMonth: "-",
        isFirstMonthOnly: true,
        notes:
          "开源桌面端永久免费（Apache-2.0）；可接本地 Claude Code / Codex 等，或 BYOK 直连厂商 API，不走 OpenDesign 托管额度",
      },
      {
        name: "Go",
        price: 67,
        firstMonthPrice: 53.6,
        period: "月",
        limit5h: "-",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 $220",
        limitMonthTokens: 3_797_750_000,
        notes:
          "轻量任务、低成本入门：Coding Plan 额度最高 $220/月，覆盖 15 款模型；团队无限邀请、额度与 10 路并发共享；含设计系统、Skill 工作流与 OpenDesign API",
      },
      {
        name: "Go Plus",
        price: 134,
        firstMonthPrice: 107.2,
        period: "月",
        limit5h: "-",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 $310",
        limitMonthTokens: 5_006_125_000,
        notes:
          "日常创作、稳定交付：Coding Plan 最高 $290/月 + 按量通用额度 $20/月（合计 $310）；覆盖 31 款模型与多模态最高 1K；20 路并发共享，支持在线发布分享与邮件支持",
      },
      {
        name: "Go Pro",
        price: 670,
        firstMonthPrice: 536,
        period: "月",
        limit5h: "-",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 $780",
        limitMonthTokens: 11_393_250_000,
        notes:
          "高频任务、更多模型：Coding Plan 最高 $660/月 + 按量通用额度 $120/月（合计 $780）；覆盖 36 款模型与多模态最高 2K；30 路并发；黑五 GLM-5.4 / DeepSeek V4.1 Flash / Eco / Hunyuan 4 Flash 7 天无限量，HappyWan / Claude / GPT 系列 9 折",
      },
      {
        name: "Go Max",
        price: 1340,
        firstMonthPrice: 1072,
        period: "月",
        limit5h: "-",
        limitWeek: "7 天滚动",
        limitMonth: "合计最高 $1,410",
        limitMonthTokens: 19_161_375_000,
        notes:
          "高强度使用：Coding Plan 最高 $1,110/月 + 按量通用额度 $300/月（合计 $1,410）；全量模型 + 多模态最高 4K + 高峰优先算力，50 路并发；黑五 GLM-5.4 7 天无限量+优先队列，DeepSeek V4.1 Flash / Eco / Hunyuan 4 Flash 7 天无限量，HappyWan 8 折+优先队列，Claude / GPT 系列 8 折",
      },
    ],
    billingUnit: "按量计费",
    tools: [
      "OpenDesign",
      "Claude Code",
      "Codex",
      "Cursor",
      "Gemini CLI",
      "OpenCode",
      "OpenClaw",
      "Hermes Agent",
      "Grok Build",
      "cc-switch",
      "DSH",
    ],
    toolCount: 11,
    tags: ["送重置卡", "美元用量", "共享工作区", "BYOK", "黑五特惠"],
  },
  {
    id: "cucloud-token",
    company: "联通云",
    product: "元景 Token Plan",
    category: "其他",
    links: { official: "https://www.cucloud.cn/product/tokenplan.html" },
    logo: { src: "/logos/cucloud.png", alt: "联通云" },
    models: ["DeepSeek V4 Pro", "DeepSeek V4 Flash", "MiniMax M2.5"],
    tiers: [
      {
        name: "Lite 个人",
        price: 15,
        period: "月",
        limit5h: "-",
        limitMonth: "6M Token",
        limitMonthTokens: 6_000_000,
        notes: "适合首次体验龙虾的尝鲜用户",
      },
      {
        name: "Pro 个人",
        price: 30,
        period: "月",
        limit5h: "-",
        limitMonth: "12M Token",
        limitMonthTokens: 12_000_000,
        notes: "适合高频使用 AI 的效率达人；2倍于 Lite 额度",
      },
      {
        name: "Max 个人",
        price: 45,
        period: "月",
        limit5h: "-",
        limitMonth: "18M Token",
        limitMonthTokens: 18_000_000,
        notes: "适合重度依赖 AI 的核心开发者；3倍于 Lite 额度",
      },
      {
        name: "Lite 团队",
        price: 198,
        period: "月",
        limit5h: "-",
        limitMonth: "25,000 Credits",
        limitMonthTokens: 227_000_000,
        notes: "轻度使用 AI 辅助的企业团队",
      },
      {
        name: "Pro 团队",
        price: 698,
        period: "月",
        limit5h: "-",
        limitMonth: "100,000 Credits",
        limitMonthTokens: 909_000_000,
        notes: "高频使用 AI 编程的开发团队；4倍于 Lite 团队额度",
      },
      {
        name: "Max 团队",
        price: 1398,
        period: "月",
        limit5h: "-",
        limitMonth: "250,000 Credits",
        limitMonthTokens: 2_270_000_000,
        notes: "重度依赖 AI 编程的核心开发团队；10倍于 Lite 团队额度",
      },
    ],
    billingUnit: "Token计费",
    tools: ["Claude Code", "OpenClaw", "Cursor", "主流编程工具"],
    toolCount: 4,
    tags: ["元景MaaS"],
  },
  {
    id: "ctyun-coding",
    company: "中国电信",
    product: "星辰 Token Plan",
    category: "其他",
    links: {
      official: "https://www.ctyun.cn/products/maas",
    },
    logo: { src: "/logos/chinatelecom.png", alt: "中国电信" },
    notice:
      "中国电信星辰 Token Plan 新购仅开放积分版，原按 Token 计量的旧套餐仅供存量用户在有效期内续订。调用时须使用 cp_ 前缀专属 API Key，仅限交互式 AI 编程工具，禁止非交互批量调用。套餐购买后立即生效，不支持退订与自动续订，每月额度重置且不结转。积分与模型兑换关系见 https://www.ctyun.cn/document/11061839/11092368",
    models: [
      "DeepSeek V4 Pro",
      "DeepSeek V4 Flash 0731",
      "GLM 5.2",
      "GLM 5.1",
      "Kimi K2.6",
      "MiniMax M3",
    ],
    tiers: [
      {
        name: "3000积分",
        price: 29,
        period: "月",
        limit5h: "-",
        limitMonth: "3,000 积分",
        limitMonthCount: 3000,
        notes:
          "入门体验；官方参考约可兑换 1,429 万 Token 的 minimax-m3 或 462 万 Token 的 kimi-k2.6（以实际消耗为准）",
      },
      {
        name: "10000积分",
        price: 89,
        period: "月",
        limit5h: "-",
        limitMonth: "10,000 积分",
        limitMonthCount: 10000,
        notes:
          "日常使用；官方参考约可兑换 4,762 万 Token 的 minimax-m3 或 1,538 万 Token 的 kimi-k2.6（以实际消耗为准）",
      },
      {
        name: "25000积分",
        price: 199,
        period: "月",
        limit5h: "-",
        limitMonth: "25,000 积分",
        limitMonthCount: 25000,
        notes:
          "轻量开发；官方参考约可兑换 11,905 万 Token 的 minimax-m3 或 3,846 万 Token 的 kimi-k2.6（以实际消耗为准）",
      },
      {
        name: "50000积分",
        price: 399,
        period: "月",
        limit5h: "-",
        limitMonth: "50,000 积分",
        limitMonthCount: 50000,
        notes:
          "专业开发；官方参考约可兑换 23,810 万 Token 的 minimax-m3 或 7,692 万 Token 的 kimi-k2.6（以实际消耗为准）",
      },
      {
        name: "100000积分",
        price: 699,
        period: "月",
        limit5h: "-",
        limitMonth: "100,000 积分",
        limitMonthCount: 100000,
        notes:
          "高频 AI 开发；官方参考约可兑换 47,619 万 Token 的 minimax-m3 或 15,385 万 Token 的 kimi-k2.6（以实际消耗为准）",
      },
    ],
    billingUnit: "积分制",
    tools: [
      "OpenClaw",
      "Claude Code",
      "OpenCode",
      "Cursor",
      "Cline",
      "Chatbox",
      "CodeBuddy",
      "Trae",
      "Hermes Agent",
      "Codex",
    ],
    toolCount: 10,
    tags: ["天翼云", "积分制", "TokenHub"],
  },
  {
    id: "cursor",
    company: "Cursor",
    product: "Cursor Plan",
    category: "其他",
    links: {
      official: "https://cursor.com/cn/pricing",
    },
    logo: { src: "/logos/cursor.svg", alt: "Cursor" },
    notice:
      "Cursor 新购统一使用 The X Subscription 体系，老套餐仍支持续费。自有模型 Grok 与 Composer 共用单一每周额度池，与 Grok 应用及机器人共享且每周重置。第三方模型在所有档位均不含免费额度，Free 与 Plus 档位不可调用，Premium 及以上档位按 API 刊例价从预付额度扣费。旧档位对应关系为 Hobby 对应 Free、Start 对应 Plus、Pro 对应 Premium、Pro+ 对应 Super、Ultra 对应 Ultra、Teams Standard 对应 Teams Premium 席位。官方定价文档见 https://cursor.com/docs/models-and-pricing",
    models: [
      "Auto",
      "Grok 4.7",
      "Grok 4.7 500k",
      "Grok 4.6",
      "Grok 4.5",
      "Composer 2.5",
      "Claude 4 Sonnet",
      "Claude 4 Sonnet 1M",
      "Claude 4.5 Haiku",
      "Claude 4.5 Opus",
      "Claude 4.5 Sonnet",
      "Claude 4.6 Opus",
      "Claude 4.6 Sonnet",
      "Claude 4.7 Opus",
      "Claude Fable 5",
      "Claude Fable 5.1",
      "Claude Haiku 5.5",
      "Claude Opus 4.8",
      "Claude Opus 5",
      "Claude Opus 5.5",
      "Claude Sonnet 5",
      "Claude Sonnet 5.5",
      "DeepSeek V4.1 Flash 1017",
      "Gemini 2.5 Flash",
      "Gemini 3 Flash",
      "Gemini 3 Pro",
      "Gemini 3 Pro Image Preview",
      "Gemini 3.1 Pro",
      "Gemini 3.5 Flash",
      "Gemini 3.5 Flash Lite",
      "Gemini 3.6 Flash",
      "Gemini 3.7 Flash",
      "Gemini 3.8 Flash",
      "Gemini 4 Argon",
      "GLM 5.2",
      "GLM 5.3",
      "GLM 5.3 Flash",
      "GPT-5",
      "GPT-5 Mini",
      "GPT-5-Codex",
      "GPT-5.1 Codex",
      "GPT-5.1 Codex Max",
      "GPT-5.1 Codex Mini",
      "GPT-5.2",
      "GPT-5.2 Codex",
      "GPT-5.3 Codex",
      "GPT-5.4",
      "GPT-5.4 Mini",
      "GPT-5.4 Nano",
      "GPT-5.5",
      "GPT-5.6 Luna",
      "GPT-5.6 Sol",
      "GPT-5.6 Terra",
      "Kimi K2.7 Code",
      "Kimi K3",
      "Muse Spark 1.3",
      "Muse Wonder",
    ],
    tiers: [
      {
        name: "Free",
        price: 0,
        period: "月",
        limit5h: "-",
        limitMonth: "有限的使用",
        notes:
          "$0/月；Agent/Chat 有限用量；含 Grok Chat/Imagine/Build 有限；无 Grok Bot；仅自有模型；第三方不可用",
      },
      {
        name: "Plus",
        price: 53.6,
        period: "月",
        limit5h: "-",
        limitMonth: "$20额度",
        requestEqMonth: 1330,
        notes:
          "$8/月（约 ¥53.6）；自有模型 + Grok Chat/Voice/Imagine/Build；无 Grok Bot、Cloud Agents、第三方",
      },
      {
        name: "Premium",
        price: 201,
        period: "月",
        limit5h: "-",
        limitMonth: "$80额度 包含第三方SOTA",
        requestEqMonth: 5320,
        notes:
          "$30/月（约 ¥201）；4× Plus 额度；含 Grok Bot、Cloud Agents、Bugbot、Origin；第三方按 API 刊例价预付扣费",
      },
      {
        name: "Super",
        price: 670,
        period: "月",
        limit5h: "-",
        limitMonth: "$300额度 包含第三方SOTA",
        requestEqMonth: 19950,
        notes:
          "$100/月（约 ¥670）；15× Plus 额度；含 Premium 全部能力与 Grok Bot；高峰优先",
      },
      {
        name: "Ultra",
        price: 1340,
        period: "月",
        limit5h: "-",
        limitMonth: "$1000额度 包含第三方SOTA",
        requestEqMonth: 66500,
        notes:
          "$200/月（约 ¥1340）；50× Plus 额度；含 Super 全部能力与 Grok Bot；优先体验新品与新模型",
      },
      {
        name: "Teams",
        price: 201,
        period: "月",
        limit5h: "-",
        limitMonth: "$80～$1000额度 包含第三方SOTA",
        requestEqMonth: 5320,
        notes:
          "席位 $30/$100/$200·月（约 ¥201/¥670/¥1340）；额度对齐个人档；含 Grok Bot；团队管理/SSO；第三方可能加 Cursor Token Rate",
      },
    ],
    billingUnit: "按量计费",
    tools: ["Cursor"],
    toolCount: 1,
    tags: ["周额度池", "X Subscription"],
  },
]
