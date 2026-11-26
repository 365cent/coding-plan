"use client"

import { StatsGrid } from "@/components/stats-bar"
import type { PingEndpoint, PingRegion } from "@/lib/ping-endpoints"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

type PingResult = {
  endpoint: PingEndpoint
  samples: number[]
  failed: number
  avg: number | null
  min: number | null
  max: number | null
  jitter: number | null
}

type FilterMode = "all" | PingRegion

const SAMPLE_COUNT = 5
const TIMEOUT_MS = 5000
const TEST_CONCURRENCY = 4
const COLOR_REFERENCE_MS = 1200
const WARMUP_COUNT = 1

function calcAvg(v: number[]) {
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null
}

function calcJitter(v: number[]) {
  if (v.length < 2) return null
  let total = 0
  for (let i = 1; i < v.length; i++) total += Math.abs(v[i] - v[i - 1])
  return Math.round(total / (v.length - 1))
}

function calcMedian(v: number[]) {
  if (v.length === 0) return null
  const sorted = [...v].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid]
}

function robustSamples(v: number[]) {
  if (v.length < 4) return v
  const med = calcMedian(v)
  if (med == null) return v

  const mad = calcMedian(v.map((x) => Math.abs(x - med)))
  if (mad == null || mad === 0) return v

  // Modified Z-score outlier rejection: |x - med| / (1.4826 * MAD) <= 3.5
  const sigma = 1.4826 * mad
  const filtered = v.filter((x) => Math.abs(x - med) / sigma <= 3.5)
  return filtered.length >= 3 ? filtered : v
}

async function pingOnce(url: string, signal?: AbortSignal): Promise<number> {
  const ctrl = new AbortController()
  const mergedSignal = signal ? AbortSignal.any([signal, ctrl.signal]) : ctrl.signal
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  const t0 = performance.now()
  try {
    await fetch(url, {
      method: "GET",
      mode: "no-cors",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: mergedSignal,
    })
    return Math.round(performance.now() - t0)
  } finally {
    clearTimeout(timer)
  }
}

async function testEndpoint(ep: PingEndpoint, signal?: AbortSignal): Promise<PingResult> {
  const rawSamples: number[] = []
  let failed = 0
  const totalAttempts = SAMPLE_COUNT + WARMUP_COUNT
  for (let i = 0; i < totalAttempts; i++) {
    if (signal?.aborted) break
    try {
      const one = await pingOnce(
        `${ep.url}${ep.url.includes("?") ? "&" : "?"}_t=${Date.now()}_${i}`,
        signal,
      )
      // Drop warm-up sample to reduce DNS/TLS cold-start skew.
      if (i >= WARMUP_COUNT) rawSamples.push(one)
    } catch {
      if (i >= WARMUP_COUNT) failed++
    }
  }
  const samples = robustSamples(rawSamples)
  return {
    endpoint: ep,
    samples,
    failed,
    avg: calcAvg(samples),
    min: samples.length ? Math.round(Math.min(...samples)) : null,
    max: samples.length ? Math.round(Math.max(...samples)) : null,
    jitter: calcJitter(samples),
  }
}

function PingIconSprite() {
  return (
    <svg aria-hidden="true" className="hidden">
      <symbol id="ic-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </symbol>
      <symbol id="ic-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      </symbol>
      <symbol id="ic-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 6 9 17l-5-5" />
      </symbol>
    </svg>
  )
}

function RegionBadge({ region }: { region: PingRegion }) {
  return (
    <span
      className={`px-1.5 py-0.5 rounded-sm text-[10px] font-medium ${
        region === "domestic" ? "bg-primary/8 text-primary" : "bg-chart-2/10 text-chart-2"
      }`}
    >
      {region === "domestic" ? "国内" : "海外"}
    </span>
  )
}

function CompanyTitle({ company, regionLabel }: { company: string; regionLabel?: string }) {
  const href = `/?q=${encodeURIComponent(`by:provider ${company}`)}`
  return (
    <span className="inline-flex items-center gap-1">
      <span>{company}</span>
      <Link
        href={href}
        className={`inline-flex items-center hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded-sm ${
          regionLabel ? "gap-0.5 text-muted-foreground/60" : "text-muted-foreground/70"
        }`}
        title={`查看${company}套餐详细`}
        aria-label={`查看${company}套餐详细`}
      >
        {regionLabel && <span className="text-[10px] sm:text-xs">({regionLabel})</span>}
        <svg className={regionLabel ? "h-2.5 w-2.5 sm:h-3 sm:w-3" : "h-3 w-3"} aria-hidden="true">
          <use href="#ic-info" />
        </svg>
      </Link>
    </span>
  )
}

function CopyButton({
  url,
  copied,
  onCopy,
  compact,
}: {
  url: string
  copied: boolean
  onCopy: (url: string) => void
  compact?: boolean
}) {
  return (
    <button
      type="button"
      onClick={() => onCopy(url)}
      className={`${compact ? "h-4 w-4" : "h-5 w-5"} shrink-0 inline-flex items-center justify-center rounded-sm transition-colors ${
        copied
          ? "text-primary/90 bg-primary/8"
          : "text-muted-foreground/80 hover:text-muted-foreground hover:bg-muted/50"
      }`}
      aria-label={copied ? "已复制" : "复制接口地址"}
      title={copied ? "已复制" : "复制"}
    >
      <svg className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} aria-hidden="true">
        <use href={copied ? "#ic-check" : "#ic-copy"} />
      </svg>
    </button>
  )
}

export function PingContent({ endpoints }: { endpoints: PingEndpoint[] }) {
  const [running, setRunning] = useState(false)
  const [results, setResults] = useState<PingResult[]>([])
  const [testCompleted, setTestCompleted] = useState(false)
  const [progress, setProgress] = useState(0)
  const [filter, setFilter] = useState<FilterMode>("all")
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null)
  const [activeIds, setActiveIds] = useState<Set<string>>(new Set())
  const runAbortRef = useRef<AbortController | null>(null)
  const copiedTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      runAbortRef.current?.abort()
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current)
    }
  }, [])

  const stats = useMemo(() => {
    let testedCount = 0
    let sumAvg = 0
    let minLatency = Infinity
    let successCount = 0

    for (const r of results) {
      testedCount++
      if (r.avg != null) {
        successCount++
        sumAvg += r.avg
        if (r.min != null && r.min < minLatency) minLatency = r.min
      }
    }

    const overallAvg = successCount > 0 ? Math.round(sumAvg / successCount) : null
    const overallMin = minLatency !== Infinity ? minLatency : null
    const availability = testedCount > 0 ? Math.round((successCount / testedCount) * 100) : null

    return [
      { label: "测试接口", value: String(endpoints.length) },
      { label: "平均延迟", value: overallAvg != null ? `${overallAvg} ms` : "—" },
      { label: "最快响应", value: overallMin != null ? `${overallMin} ms` : "—" },
      { label: "连通率", value: availability != null ? `${availability}%` : "—" },
    ]
  }, [endpoints.length, results])

  const displayRows = useMemo(() => {
    const resultMap = new Map(results.map((r) => [r.endpoint.id, r]))
    const filteredEndpoints =
      filter === "all" ? endpoints : endpoints.filter((ep) => ep.region === filter)

    const orderedEndpoints = testCompleted
      ? [...filteredEndpoints].sort((a, b) => {
          const aAvg = resultMap.get(a.id)?.avg
          const bAvg = resultMap.get(b.id)?.avg
          if (aAvg == null && bAvg == null) return 0
          if (aAvg == null) return 1
          if (bAvg == null) return -1
          return aAvg - bAvg
        })
      : filteredEndpoints

    return orderedEndpoints.map((endpoint) => ({
      endpoint,
      result: resultMap.get(endpoint.id),
    }))
  }, [endpoints, results, filter, testCompleted])

  const maxAvg = useMemo(() => {
    let m = 0
    for (const row of displayRows) {
      if (row.result?.avg != null && row.result.avg > m) m = row.result.avg
    }
    return Math.max(m, COLOR_REFERENCE_MS)
  }, [displayRows])

  const run = useCallback(async () => {
    runAbortRef.current?.abort()
    const controller = new AbortController()
    runAbortRef.current = controller
    const { signal } = controller

    setRunning(true)
    setTestCompleted(false)
    setResults([])
    setProgress(0)
    setActiveIds(new Set())
    const resultByIndex: Array<PingResult | undefined> = new Array(endpoints.length)
    let nextIndex = 0
    let completed = 0

    const worker = async () => {
      while (!signal.aborted) {
        const i = nextIndex
        nextIndex += 1
        if (i >= endpoints.length) return
        const ep = endpoints[i]
        setActiveIds((prev) => {
          const next = new Set(prev)
          next.add(ep.id)
          return next
        })
        const res = await testEndpoint(ep, signal)
        setActiveIds((prev) => {
          const next = new Set(prev)
          next.delete(ep.id)
          return next
        })
        if (signal.aborted) return
        resultByIndex[i] = res
        completed += 1
        setResults(resultByIndex.filter((r): r is PingResult => r !== undefined))
        setProgress(Math.round((completed / endpoints.length) * 100))
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(TEST_CONCURRENCY, endpoints.length) }, () => worker()),
    )

    if (!signal.aborted && completed === endpoints.length) {
      setTestCompleted(true)
    }
    setActiveIds(new Set())
    if (runAbortRef.current === controller) runAbortRef.current = null
    setRunning(false)
  }, [endpoints])

  const stop = useCallback(() => {
    runAbortRef.current?.abort()
    setActiveIds(new Set())
  }, [])

  const copyUrl = useCallback(async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiedUrl(url)
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedUrl(null)
        copiedTimerRef.current = null
      }, 1400)
    } catch {
      // Clipboard API may be blocked in non-secure or restricted contexts.
    }
  }, [])

  return (
    <>
      <PingIconSprite />

      <div className="sticky top-[5.5rem] sm:top-14 z-30 bg-background/80 backdrop-blur-xl border-b border-border">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between overflow-x-auto">
          <div className="flex items-center gap-1.5 shrink-0">
            {(["all", "domestic", "international"] as FilterMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilter(mode)}
                aria-pressed={filter === mode}
                className={`h-8 px-2.5 inline-flex items-center rounded-lg text-xs font-medium whitespace-nowrap transition-all border border-transparent cursor-pointer ${
                  filter === mode
                    ? "bg-primary text-primary-foreground"
                    : "bg-background/60 text-foreground border-border/70 hover:bg-accent"
                }`}
              >
                {mode === "all" ? "全部" : mode === "domestic" ? "国内" : "海外"}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-4">
            {running && (
              <button
                type="button"
                onClick={stop}
                className="h-8 px-3 rounded-md border border-border/70 text-xs font-medium text-foreground hover:bg-accent transition-colors shrink-0 cursor-pointer"
              >
                停止
              </button>
            )}
            <button
              type="button"
              onClick={run}
              disabled={running}
              className="h-8 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed transition shrink-0 cursor-pointer"
            >
              {running ? `测试中 ${progress}%` : results.length > 0 ? "重新测试" : "开始测试"}
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 pb-6 pt-6">
        {/* Mobile card list */}
        <div className="md:hidden space-y-2">
          {displayRows.length === 0 ? (
            <div className="rounded-lg border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              点击「开始测试」发起延迟检测
            </div>
          ) : (
            displayRows.map(({ endpoint, result }, idx) => {
              const pct = result?.avg != null ? Math.max((result.avg / maxAvg) * 100, 4) : 0
              const hue = result?.avg != null ? Math.max(120 - (result.avg / maxAvg) * 120, 0) : 120
              return (
                <div
                  key={`mobile-${endpoint.id}`}
                  className="rounded-lg border border-border bg-card p-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2"
                >
                  <div className="min-w-0 flex items-start gap-2">
                    <img
                      src={endpoint.logoSrc}
                      alt={endpoint.logoAlt}
                      width={20}
                      height={20}
                      decoding="async"
                      loading={idx < 6 ? "eager" : "lazy"}
                      className="h-4 w-4 rounded bg-secondary/50 object-contain shrink-0 self-center"
                    />
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5">
                        <div className="text-xs font-medium text-foreground leading-tight">
                          <CompanyTitle company={endpoint.company} regionLabel={endpoint.regionLabel} />
                        </div>
                        <RegionBadge region={endpoint.region} />
                      </div>
                      <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">{endpoint.product}</p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-[10px] text-muted-foreground">{testCompleted ? `#${idx + 1}` : "未排名"}</p>
                    <p className="text-xs font-medium text-foreground">
                      {!result
                        ? activeIds.has(endpoint.id)
                          ? "测试中"
                          : "未测试"
                        : result.avg == null
                          ? "超时"
                          : `${result.avg} ms`}
                    </p>
                  </div>

                  <div className="col-span-2 flex items-center gap-2">
                    <div className="flex-1 h-2 rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: result?.avg != null ? `${pct}%` : "0%",
                          backgroundColor: `hsl(${hue} 70% 50%)`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="col-span-2 inline-flex max-w-full items-center gap-1 rounded-md border border-border/40 bg-muted/20 px-1.5 py-0.5">
                    <code className="text-[10px] leading-snug text-muted-foreground/80 break-all font-normal">
                      {endpoint.url}
                    </code>
                    <CopyButton url={endpoint.url} copied={copiedUrl === endpoint.url} onCopy={copyUrl} compact />
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full table-fixed text-left text-sm xl:table-auto">
            <thead>
              <tr className="border-b border-border bg-secondary/40">
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap w-10">排名</th>
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap">平台</th>
                <th className="hidden px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap lg:table-cell">区域</th>
                <th className="hidden px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap md:table-cell md:w-64 lg:w-72 xl:w-auto">
                  接口地址
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap text-right hidden md:table-cell">平均</th>
                <th className="hidden px-4 py-3 text-right text-xs font-semibold text-muted-foreground whitespace-nowrap 2xl:table-cell">最低</th>
                <th className="hidden px-4 py-3 text-right text-xs font-semibold text-muted-foreground whitespace-nowrap 2xl:table-cell">最高</th>
                <th className="hidden px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap text-right lg:table-cell">抖动</th>
                <th className="w-40 px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  延迟
                </th>
              </tr>
            </thead>
            <tbody>
              {displayRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                    点击「开始测试」发起延迟检测
                  </td>
                </tr>
              ) : (
                displayRows.map(({ endpoint, result }, idx) => {
                  const pct = result?.avg != null ? Math.max((result.avg / maxAvg) * 100, 4) : 0
                  const hue = result?.avg != null ? Math.max(120 - (result.avg / maxAvg) * 120, 0) : 120
                  return (
                    <tr
                      key={endpoint.id}
                      className="border-b border-border last:border-b-0 hover:bg-accent/40 transition-colors"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground font-medium">
                        {testCompleted ? idx + 1 : "-"}
                      </td>
                      <th scope="row" className="px-2 sm:px-4 py-2.5 sm:py-3 sticky left-0 bg-card z-10 text-left font-normal">
                        <div className="min-w-[132px] sm:min-w-[170px] flex items-start gap-1.5 sm:gap-2">
                          <img
                            src={endpoint.logoSrc}
                            alt={endpoint.logoAlt}
                            width={20}
                            height={20}
                            decoding="async"
                            loading={idx < 6 ? "eager" : "lazy"}
                            className="h-4 w-4 sm:h-5 sm:w-5 rounded bg-secondary/50 object-contain shrink-0 mt-0.5"
                          />
                          <div>
                            <div className="text-xs sm:text-sm font-medium text-foreground leading-tight">
                              <CompanyTitle company={endpoint.company} regionLabel={endpoint.regionLabel} />
                            </div>
                            <p className="text-[10px] sm:text-[11px] text-muted-foreground leading-tight mt-0.5">
                              {endpoint.product}
                            </p>
                          </div>
                        </div>
                      </th>
                      <td className="hidden px-4 py-3 whitespace-nowrap lg:table-cell">
                        <RegionBadge region={endpoint.region} />
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell md:w-64 lg:w-72 xl:w-auto">
                        <div className="flex w-full min-w-0 items-center gap-1 rounded-md border border-border/40 bg-muted/20 px-1.5 py-0.5 xl:inline-flex xl:w-auto xl:min-w-80">
                          <code className="w-0 min-w-0 flex-1 truncate whitespace-nowrap text-[11px] font-normal leading-snug text-muted-foreground/80 xl:w-auto xl:flex-none xl:overflow-visible xl:text-clip">
                            {endpoint.url}
                          </code>
                          <CopyButton url={endpoint.url} copied={copiedUrl === endpoint.url} onCopy={copyUrl} />
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right tabular-nums hidden md:table-cell">{result?.avg ?? "—"}</td>
                      <td className="hidden px-4 py-3 text-right text-muted-foreground tabular-nums whitespace-nowrap 2xl:table-cell">{result?.min ?? "—"}</td>
                      <td className="hidden px-4 py-3 text-right text-muted-foreground tabular-nums whitespace-nowrap 2xl:table-cell">{result?.max ?? "—"}</td>
                      <td className="hidden px-4 py-3 whitespace-nowrap text-right tabular-nums text-muted-foreground lg:table-cell">{result?.jitter ?? "—"}</td>
                      <td className="min-w-0 px-4 py-3">
                        {result?.avg != null ? (
                          <div className="flex flex-col items-end sm:flex-row sm:items-center gap-1 sm:gap-2">
                            <div className="min-w-0 flex-1 h-2 rounded-full bg-secondary overflow-hidden">
                              <div
                                className="h-full rounded-full transition-[width] duration-300"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: `hsl(${hue} 70% 50%)`,
                                }}
                              />
                            </div>
                            <span className="text-[11px] tabular-nums text-muted-foreground whitespace-nowrap w-12 text-right">
                              {result.avg} ms
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {!result ? (activeIds.has(endpoint.id) ? "测试中" : "未测试") : "超时"}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-muted-foreground mt-3">
          每个接口预热 {WARMUP_COUNT} 次后测试 {SAMPLE_COUNT} 次；结果采用稳健统计（基于中位数与 MAD 的异常值过滤）。并发 {TEST_CONCURRENCY} 路，超时 {TIMEOUT_MS / 1000}s。受浏览器跨域策略与本地网络环境影响，结果仅作参考。
        </p>
      </div>

      <StatsGrid items={stats} className="mt-2" />
    </>
  )
}
