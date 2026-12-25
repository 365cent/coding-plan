import { plans } from "@/lib/plans-data"
import { buildPlanOrderIndex, compareByHomepageDefaultOrder } from "@/lib/plan-default-sort"

export type PingRegion = "domestic" | "international"

export const PING_FAQS: readonly { q: string; a: string }[] = [
  {
    q: "API延迟低是否意味着大模型的响应速度更快？",
    a: "存在相关性，但不完全对等。HTTP Ping 测试主要衡量设备至 API 服务器端点的网络建立及响应时间。低网络延迟是实现快速响应的重要基础，能有效缩减请求前置耗时。然而，大模型实际的输出体感（如首字响应时间 TTFT 和每秒生成吞吐量 TPS）更核心地受制于模型参数规模、厂商下发的推理算力，以及高并发态下的集群限流策略。总体而言，网络延迟是影响用户最终交互体感的子集变量。",
  },
  {
    q: "为什么部分接口的测速状态会显示为“超时”？",
    a: "主要由客户端安全策略拦截或物理网络链路拥堵引起。国际出口流量波动、运营商路由策略、TLS 握手受阻或本地防火墙/代理规则限制均可导致探测请求超时。测速超时客观反映了当前测试节点环境直连目标服务器的受阻状态，但不可直接作为判定该 API 骨干服务产生故障的绝对依据。",
  },
  {
    q: "为什么在服务器发起的API请求，其延迟表现通常优于本地浏览器的测速结果？",
    a: "网络拓扑结构与路由节点的物理差异决定了耗时量级。商业云服务器通常部署于高等级数据中心，具备直连大厂 API 网关的骨干网络支撑；部分场景下（如云上同城内网调用），路由链路得到高度精简，延迟可下探至毫秒级。相对而言，通过个人宽带的客户端链路需经多级市级、省级运营商节点汇集处理，传输损耗客观存在。因此，在生产环境下于服务器端发起部署请求，其实际通讯效率通常优于个人设备的浏览器直接评测。",
  },
]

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
  { planId: "opendesign", provider: "OpenDesign", url: "https://api.opendesign.cn/v1", region: "domestic" },
  { planId: "opendesign-intl", provider: "OpenDesign", regionLabel: "国际站", url: "https://amr-link.open-design.ai/v1", region: "international" },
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
  { planId: "ctyun-coding", provider: "天翼云", url: "https://ai.ctaigw.cn/coding/v1", region: "domestic" },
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
