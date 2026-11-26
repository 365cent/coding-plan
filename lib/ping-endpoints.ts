import { plans } from "@/lib/plans-data"
import { buildPlanOrderIndex, compareByHomepageDefaultOrder } from "@/lib/plan-default-sort"

export type PingRegion = "domestic" | "international"

export type PingEndpoint = {
  id: string
  planId: string
  endpointOrder?: number
  provider: string
  /** Canonical company name matching `plans-data.ts` (used for `by:provider` navigation). */
  company: string
  /** Optional regional suffix shown next to the company name (e.g. 华北 / 国际站 / 亚太). */
  regionLabel?: string
  product: string
  logoSrc: string
  logoAlt: string
  url: string
  region: PingRegion
}

type PingEndpointSeed = {
  planId: string
  endpointOrder?: number
  provider: string
  regionLabel?: string
  product?: string
  url: string
  region: PingRegion
}

const ENDPOINT_SEEDS: PingEndpointSeed[] = [
  { planId: "aliyun-token", provider: "百炼 Token Plan", regionLabel: "华北", url: "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1", region: "domestic" },
  { planId: "tencent", provider: "腾讯云", url: "https://api.lkeap.cloud.tencent.com/plan/v3", region: "domestic" },
  { planId: "ark-agent", provider: "火山方舟 Agent Plan", url: "https://ark.cn-beijing.volces.com/api/plan/v3", region: "domestic" },
  { planId: "opencode-go", provider: "OpenCode Go", url: "https://opencode.ai/inference/go/v1", region: "international" },
  { planId: "opendesign-go", provider: "OpenDesign Go", url: "https://amr-link.open-design.ai/v1", region: "international" },
  { planId: "ark", endpointOrder: 0, provider: "火山方舟", url: "https://ark.cn-beijing.volces.com/api/coding/v3", region: "domestic" },
  { planId: "ark", endpointOrder: 1, provider: "BytePlus（字节国际站）", regionLabel: "国际站", product: "BytePlus Coding", url: "https://ark.ap-southeast.bytepluses.com/api/coding", region: "international" },
  { planId: "jdcloud", provider: "京东云", url: "https://modelservice.jdcloud.com/tokenPlan/openai/v1", region: "domestic" },
  { planId: "xiaomi-mimo", endpointOrder: 0, provider: "MiMo", url: "https://token-plan-cn.xiaomimimo.com/v1", region: "domestic" },
  { planId: "xiaomi-mimo", endpointOrder: 1, provider: "MiMo（亚太）", regionLabel: "亚太", url: "https://token-plan-sgp.xiaomimimo.com/v1", region: "international" },
  { planId: "xiaomi-mimo", endpointOrder: 2, provider: "MiMo（欧洲）", regionLabel: "欧洲", url: "https://token-plan-ams.xiaomimimo.com/v1", region: "international" },
  { planId: "infini", provider: "Infini", url: "https://cloud.infini-ai.com/maas/coding/v1", region: "domestic" },
  { planId: "step-plan", endpointOrder: 0, provider: "阶跃星辰", url: "https://api.stepfun.com/step_plan/v1", region: "domestic" },
  { planId: "step-plan", endpointOrder: 1, provider: "阶跃星辰（国际站）", regionLabel: "国际站", url: "https://api.stepfun.ai/step_plan/v1", region: "international" },
  { planId: "minimax", endpointOrder: 0, provider: "MiniMax", url: "https://api.minimax.cn/v1/", region: "domestic" },
  { planId: "minimax", endpointOrder: 1, provider: "MiniMax（国际站）", regionLabel: "国际站", url: "https://api.minimax.io/v1", region: "international" },
  { planId: "tuanjie-codely", provider: "团结 Codely", url: "https://codely-litellm.tuanjie.cn/v1", region: "domestic" },
  { planId: "xfyun", provider: "科大讯飞", url: "https://maas-token-api.cn-huabei-1.xf-yun.com/v2", region: "domestic" },
  { planId: "glm", provider: "智谱大模型", url: "https://open.bigmodel.cn/api/coding/paas/v4", region: "domestic" },
  { planId: "zai-glm", provider: "智谱Z.ai", url: "https://api.z.ai/api/coding/paas/v4", region: "international" },
  { planId: "ucloud", provider: "UCloud", url: "https://cp.compshare.cn/v1/", region: "domestic" },
  { planId: "baidu", provider: "千帆", url: "https://qianfan.baidubce.com/v2/tokenplan/personal", region: "domestic" },
  { planId: "kimi", provider: "Kimi", url: "https://api.kimi.com/coding/v1", region: "domestic" },
  { planId: "cursor", provider: "Cursor", url: "https://api2.cursor.sh/", region: "international" },
  { planId: "scnet", provider: "超算互联网", url: "https://api.scnet.cn/api/llm/v1", region: "domestic" },
  { planId: "ctyun-coding", provider: "天翼云", url: "https://eaichat.ctyun.cn/ai/platform/v2/cp", region: "domestic" },
]

const PLANS_BY_ID = new Map(plans.map((p) => [p.id, p]))
const PLAN_ORDER = buildPlanOrderIndex(plans)

export const PING_ENDPOINTS: PingEndpoint[] = ENDPOINT_SEEDS.map((seed) => {
  const plan = PLANS_BY_ID.get(seed.planId)
  if (!plan || !plan.logo) {
    throw new Error(`Missing plan or logo for ping endpoint planId="${seed.planId}"`)
  }
  return {
    id: `${seed.planId}:${seed.endpointOrder ?? 0}`,
    planId: seed.planId,
    endpointOrder: seed.endpointOrder,
    provider: seed.provider,
    company: plan.company,
    regionLabel: seed.regionLabel,
    product: seed.product ?? plan.product,
    logoSrc: plan.logo.src,
    logoAlt: plan.logo.alt,
    url: seed.url,
    region: seed.region,
  }
}).sort((a, b) => compareByHomepageDefaultOrder(PLAN_ORDER, a, b))

export const PING_ENDPOINTS_BY_PLAN_ID: ReadonlyMap<
  string,
  readonly { provider: string; region: PingRegion; url: string }[]
> = (() => {
  const map = new Map<string, { provider: string; region: PingRegion; url: string }[]>()
  for (const ep of PING_ENDPOINTS) {
    const list = map.get(ep.planId) ?? []
    list.push({ provider: ep.provider, region: ep.region, url: ep.url })
    map.set(ep.planId, list)
  }
  return map
})()
