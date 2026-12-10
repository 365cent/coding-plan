import {
  type Plan,
  effectiveToolCount,
  lowestPaidRegularTier,
  planComparableMonthlyPrice,
  planRequestsPerYuan,
  purchasableRegularTiers,
  tierComparableMonthly,
} from "./plans-data"

export { effectiveToolCount }

export const DEFAULT_TABLE_LEADER_IDS = ["opendesign-go", "ark-agent", "aliyun-token", "tencent"] as const

export type PlanMetrics = {
  price: number
  free: boolean
  /** 性价比主指标：每元月等效调用次数（有官方可折算配额时） */
  requestsPerYuan: number | undefined
  /** 性价比兜底指标：无配额数据时按模型/工具丰富度估算 */
  fallbackPerYuan: number
}

export function defaultLeaderRank(planId: string): number {
  const idx = DEFAULT_TABLE_LEADER_IDS.indexOf(planId as (typeof DEFAULT_TABLE_LEADER_IDS)[number])
  return idx === -1 ? DEFAULT_TABLE_LEADER_IDS.length : idx
}

function isFreeSubscription(plan: Plan): boolean {
  const prices = purchasableRegularTiers(plan)
    .map((t) => tierComparableMonthly(t))
    .filter((p) => Number.isFinite(p))
  return prices.length > 0 && Math.max(...prices) === 0
}

export function computePlanMetrics(plan: Plan): PlanMetrics {
  const price = planComparableMonthlyPrice(plan) ?? Infinity
  const basic = lowestPaidRegularTier(plan)
  const valuePrice = basic ? tierComparableMonthly(basic) : price
  return {
    price,
    free: isFreeSubscription(plan),
    requestsPerYuan: planRequestsPerYuan(plan),
    fallbackPerYuan:
      valuePrice > 0 && Number.isFinite(valuePrice)
        ? (plan.models.length * 10 + effectiveToolCount(plan) * 5) / valuePrice
        : 0,
  }
}

/** 性价比对比：有官方可折算配额的平台一律排在仅能按模型/工具数估算的平台之前 */
export function comparePlanValue(ma: PlanMetrics, mb: PlanMetrics): number {
  if (ma.requestsPerYuan !== undefined || mb.requestsPerYuan !== undefined) {
    if (ma.requestsPerYuan === undefined) return 1
    if (mb.requestsPerYuan === undefined) return -1
    if (ma.requestsPerYuan !== mb.requestsPerYuan) return mb.requestsPerYuan - ma.requestsPerYuan
  }
  return mb.fallbackPerYuan - ma.fallbackPerYuan
}

export function compareFreeLast(ma: PlanMetrics, mb: PlanMetrics): number {
  if (ma.free === mb.free) return 0
  return ma.free ? 1 : -1
}

/** 首页默认排序：置顶平台 → 付费优先 → 性价比 → plans-data 原始顺序 */
export function sortPlansDefault(plans: Plan[]): Plan[] {
  const metrics = new Map(plans.map((p) => [p.id, computePlanMetrics(p)]))
  const originalIndex = new Map(plans.map((p, idx) => [p.id, idx]))

  return [...plans].sort((a, b) => {
    const leaderDiff = defaultLeaderRank(a.id) - defaultLeaderRank(b.id)
    if (leaderDiff) return leaderDiff
    const ma = metrics.get(a.id)!
    const mb = metrics.get(b.id)!
    const freeCmp = compareFreeLast(ma, mb)
    if (freeCmp !== 0) return freeCmp
    const valueCmp = comparePlanValue(ma, mb)
    if (valueCmp !== 0) return valueCmp
    return (originalIndex.get(a.id) ?? 0) - (originalIndex.get(b.id) ?? 0)
  })
}

export function buildPlanOrderIndex(plans: Plan[]): Map<string, number> {
  return new Map(sortPlansDefault(plans).map((plan, index) => [plan.id, index]))
}

export function compareByHomepageDefaultOrder<T extends { planId: string; endpointOrder?: number }>(
  planOrder: Map<string, number>,
  a: T,
  b: T,
): number {
  const planRankDiff = (planOrder.get(a.planId) ?? Number.MAX_SAFE_INTEGER) - (planOrder.get(b.planId) ?? Number.MAX_SAFE_INTEGER)
  if (planRankDiff !== 0) return planRankDiff
  return (a.endpointOrder ?? 0) - (b.endpointOrder ?? 0)
}
