import { type Plan, effectiveToolCount, planComparableMonthlyPrice } from "@/lib/plans-data"

export type StatItem = {
  label: string
  value: string
}

export function StatsGrid({ items, className = "mt-6" }: { items: StatItem[]; className?: string }) {
  return (
    <div className={`max-w-7xl mx-auto px-6 pb-2 w-full ${className}`}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 w-full">
        {items.map((s) => (
          <div
            key={s.label}
            className="flex flex-col items-center justify-center px-4 py-4 rounded-lg bg-card border border-border min-h-[72px]"
          >
            <span className="text-xl font-bold text-foreground">{s.value}</span>
            <span className="text-xs text-muted-foreground mt-1">{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function StatsBar({ plans }: { plans: Plan[] }) {
  const perPlanMonthly = plans
    .map((p) => planComparableMonthlyPrice(p))
    .filter((x): x is number => x !== undefined && Number.isFinite(x))

  const avgMonthly = perPlanMonthly.length
    ? perPlanMonthly.reduce((a, b) => a + b, 0) / perPlanMonthly.length
    : NaN
  const allModels = new Set(plans.flatMap((p) => p.models))
  const totalTools = Math.max(...plans.map(effectiveToolCount))

  return (
    <StatsGrid
      items={[
        { label: "平台对比", value: String(plans.length) },
        { label: "平均月付", value: Number.isFinite(avgMonthly) ? `¥${avgMonthly.toFixed(1)}` : "—" },
        { label: "可选模型", value: `${allModels.size}+` },
        { label: "编程工具", value: `${totalTools}+` },
      ]}
    />
  )
}
