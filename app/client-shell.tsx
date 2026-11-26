"use client"

import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import {
  type Plan,
  type PlanCategory,
  comparePlanRateLimits,
  effectiveToolCount,
  modelMatchesQuery,
} from "@/lib/plans-data"
import {
  compareFreeLast,
  comparePlanValue,
  computePlanMetrics,
} from "@/lib/plan-default-sort"
import { FilterBar } from "@/components/filter-bar"
import { ViewToggle } from "@/components/view-toggle"
import { ComparisonTable } from "@/components/comparison-table"

const PlanCard = dynamic(() =>
  import("@/components/plan-card").then((m) => m.PlanCard),
)

const CATEGORY_ORDER: PlanCategory[] = ["国内大厂", "其他"]

function SearchParamsSync({ onChange }: { onChange: (q: string) => void }) {
  const q = useSearchParams().get("q") ?? ""
  useEffect(() => onChange(q), [q, onChange])
  return null
}

export function ClientShell({ plans }: { plans: Plan[] }) {
  const [search, setSearch] = useState("")
  const [billingFilter, setBillingFilter] = useState("全部")
  const [categoryFilter, setCategoryFilter] = useState<PlanCategory | "">("")
  const [sortBy, setSortBy] = useState("default")
  const [view, setView] = useState<"cards" | "table">("table")

  const syncFromUrl = useCallback((q: string) => {
    setSearch(q)
    setView(q.startsWith("by:provider ") ? "cards" : "table")
  }, [])

  useEffect(() => {
    if (!("modelContext" in navigator) && !("modelContext" in document)) return
    let cleanup: (() => void) | undefined
    void import("@/lib/webmcp").then(({ initWebMcp }) => {
      cleanup = initWebMcp(plans, setSearch)
    })
    return () => cleanup?.()
  }, [plans])

  const billingOptions = useMemo(() => {
    const preferred: readonly string[] = ["全部", "API请求", "按量计费", "Token计费", "积分制", "请求次数"]
    const set = new Set<string>(plans.map((p) => p.billingUnit))
    const rest = Array.from(set).filter((x) => !preferred.includes(x))
    return [...preferred.filter((x) => x === "全部" || set.has(x)), ...rest]
  }, [plans])

  const metrics = useMemo(
    () => (sortBy === "default" ? null : new Map(plans.map((p) => [p.id, computePlanMetrics(p)]))),
    [plans, sortBy],
  )

  const filtered = useMemo(() => {
    let result = plans

    if (categoryFilter) {
      result = result.filter((p) => p.category === categoryFilter)
    }

    if (search) {
      if (search.startsWith("by:provider ")) {
        const providerName = search.slice(12).trim()
        result = result.filter((p) => p.company === providerName)
      } else {
        const q = search.toLowerCase()
        result = result.filter(
          (p) =>
            p.company.toLowerCase().includes(q) ||
            p.product.toLowerCase().includes(q) ||
            p.models.some((m) => modelMatchesQuery(m, search)) ||
            p.tools.some((t) => t.toLowerCase().includes(q)),
        )
      }
    }

    if (billingFilter !== "全部") {
      result = result.filter((p) => p.billingUnit === billingFilter)
    }

    if (sortBy === "default" || !metrics) {
      return result
    }

    const keepCategoryGroup =
      !categoryFilter &&
      sortBy !== "price-asc" &&
      sortBy !== "price-desc" &&
      sortBy !== "requests"

    return [...result].sort((a, b) => {
      if (keepCategoryGroup) {
        const rankDiff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)
        if (rankDiff !== 0) return rankDiff
      }

      const ma = metrics.get(a.id)!
      const mb = metrics.get(b.id)!
      const freeCmp = compareFreeLast(ma, mb)
      if (freeCmp !== 0) return freeCmp

      switch (sortBy) {
        case "price-asc":
          return ma.price - mb.price
        case "price-desc":
          return mb.price - ma.price
        case "value":
          return comparePlanValue(ma, mb)
        case "models":
          return b.models.length - a.models.length
        case "tools":
          return effectiveToolCount(b) - effectiveToolCount(a)
        case "requests":
          return comparePlanRateLimits(a, b)
        default:
          return 0
      }
    })
  }, [plans, search, billingFilter, categoryFilter, sortBy, metrics])

  return (
    <>
      <Suspense fallback={null}>
        <SearchParamsSync onChange={syncFromUrl} />
      </Suspense>
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        billingFilter={billingFilter}
        onBillingFilterChange={setBillingFilter}
        billingOptions={billingOptions}
        categoryFilter={categoryFilter}
        onCategoryChange={setCategoryFilter}
        sortBy={sortBy}
        onSortByChange={setSortBy}
      />

      <div id="plans" className="max-w-7xl mx-auto px-6 py-6">
        <div className="flex items-center justify-between mb-5">
          <p className="text-sm text-muted-foreground">
            {filtered.length === plans.length
              ? `共 ${filtered.length} 个平台`
              : `筛选出 ${filtered.length} / ${plans.length} 个平台`}
          </p>
          <ViewToggle view={view} onViewChange={setView} />
        </div>

        {filtered.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-muted-foreground">未找到匹配的套餐</p>
          </div>
        ) : view === "cards" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((plan) => (
              <PlanCard key={plan.id} plan={plan} />
            ))}
          </div>
        ) : (
          <ComparisonTable plans={filtered} />
        )}
      </div>
    </>
  )
}
