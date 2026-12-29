import { useEffect, useMemo, useRef, useState } from "react"
import { cn } from "cn"
import { useI18n } from "@/i18n"
import { clampPct, dateLocale, fmtFull, fmtPct } from "@/lib/format"

export interface LineChartSeries {
  key: string
  label: string
}

export interface LineChartPoint {
  at: number
  [key: string]: number | null | undefined
}

interface LineChartProps {
  rows: LineChartPoint[]
  series: LineChartSeries[]
  height?: number
  area?: boolean
  alwaysDots?: boolean
  ariaLabel: string
}

export function LineChart({
  rows,
  series,
  height = 220,
  area = false,
  alwaysDots = false,
  ariaLabel,
}: LineChartProps) {
  const { lang, t } = useI18n()
  const shellRef = useRef<HTMLDivElement | null>(null)
  const [containerWidth, setContainerWidth] = useState(640)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  useEffect(() => {
    const el = shellRef.current
    if (!el) return
    const update = () => {
      const w = el.clientWidth
      if (w > 0) setContainerWidth(w)
    }
    update()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const activeSeries = useMemo(
    () =>
      series.filter((s) =>
        rows.some((r) => {
          const v = r[s.key]
          return typeof v === "number" && Number.isFinite(v)
        })
      ),
    [rows, series]
  )

  if (!rows.length || !activeSeries.length) return null

  const W = Math.max(300, Math.min(760, Math.floor(containerWidth || 640)))
  const H = W < 440 ? Math.min(height, 196) : height
  const padL = 38
  const padR = 12
  const padT = 12
  const padB = 25
  const plotW = W - padL - padR
  const plotH = H - padT - padB
  const minT = rows[0].at
  const maxT = rows[rows.length - 1].at
  const span = maxT - minT

  const xFor = (ts: number) =>
    maxT === minT ? padL + plotW / 2 : padL + ((ts - minT) / (maxT - minT)) * plotW
  const yFor = (val: number) => padT + (1 - clampPct(val) / 100) * plotH

  const tickIndices: number[] = []
  if (rows.length === 1) {
    tickIndices.push(0)
  } else {
    const count = W < 420 ? 2 : W < 560 ? 3 : 4
    for (let i = 0; i < count; i++) {
      const idx = Math.round(((rows.length - 1) * i) / (count - 1))
      if (!tickIndices.includes(idx)) tickIndices.push(idx)
    }
  }

  const formatTick = (ts: number) => {
    const d = new Date(ts * 1000)
    try {
      if (span !== 0 && span <= 2 * 86400) {
        return new Intl.DateTimeFormat(dateLocale(lang), {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(d)
      }
      if (d.getFullYear() !== new Date().getFullYear()) {
        return new Intl.DateTimeFormat(dateLocale(lang), {
          year: "numeric",
          month: "short",
          day: "numeric",
        }).format(d)
      }
      return new Intl.DateTimeFormat(dateLocale(lang), {
        month: "short",
        day: "numeric",
      }).format(d)
    } catch {
      return ""
    }
  }

  const nearestIndex = (clientX: number) => {
    const rect = shellRef.current?.getBoundingClientRect()
    if (!rect || !rect.width) return rows.length - 1
    const svgX = ((clientX - rect.left) / rect.width) * W
    let best = 0
    let bestDist = Infinity
    for (let i = 0; i < rows.length; i++) {
      const dist = Math.abs(xFor(rows[i].at) - svgX)
      if (dist < bestDist) {
        bestDist = dist
        best = i
      }
    }
    return best
  }

  const safeIndex =
    activeIndex == null ? null : Math.max(0, Math.min(rows.length - 1, activeIndex))
  const tipRow = safeIndex != null ? rows[safeIndex] : null
  const tipLeftPct = tipRow ? Math.max(16, Math.min(84, (xFor(tipRow.at) / W) * 100)) : 50

  const computedAria =
    safeIndex != null
      ? `${ariaLabel} ${t("trendPoint", { i: safeIndex + 1, n: rows.length })}`
      : ariaLabel

  return (
    <div
      ref={shellRef}
      tabIndex={0}
      role="img"
      aria-label={computedAria}
      onPointerMove={(e) => setActiveIndex(nearestIndex(e.clientX))}
      onPointerDown={(e) => setActiveIndex(nearestIndex(e.clientX))}
      onPointerLeave={() => setActiveIndex(null)}
      onFocus={() => setActiveIndex((prev) => prev ?? rows.length - 1)}
      onBlur={() => setActiveIndex(null)}
      onKeyDown={(e) => {
        const cur = safeIndex ?? rows.length - 1
        if (e.key === "ArrowLeft") {
          e.preventDefault()
          setActiveIndex(Math.max(0, cur - 1))
        } else if (e.key === "ArrowRight") {
          e.preventDefault()
          setActiveIndex(Math.min(rows.length - 1, cur + 1))
        } else if (e.key === "Home") {
          e.preventDefault()
          setActiveIndex(0)
        } else if (e.key === "End") {
          e.preventDefault()
          setActiveIndex(rows.length - 1)
        } else if (e.key === "Escape") {
          setActiveIndex(null)
        }
      }}
      className="relative w-full touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="presentation"
        aria-hidden="true"
        className="block h-auto w-full overflow-visible"
      >
        {[100, 75, 50, 25, 0].map((v) => {
          const y = yFor(v)
          return (
            <g key={v}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                strokeDasharray={v === 0 ? undefined : "2 4"}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-muted-foreground text-[10px]"
              >
                {v}%
              </text>
            </g>
          )
        })}

        {tickIndices.map((idx, k) => {
          const tx = xFor(rows[idx].at)
          const anchor =
            tickIndices.length === 1
              ? "middle"
              : k === 0
                ? "start"
                : k === tickIndices.length - 1
                  ? "end"
                  : "middle"
          return (
            <text
              key={idx}
              x={tx}
              y={H - 6}
              textAnchor={anchor}
              className="fill-muted-foreground text-[10px]"
            >
              {formatTick(rows[idx].at)}
            </text>
          )
        })}

        {activeSeries.map((s, sIdx) => {
          const valid = rows
            .map((r) => {
              const v = r[s.key]
              return typeof v === "number" && Number.isFinite(v)
                ? { x: xFor(r.at), y: yFor(v) }
                : null
            })
            .filter((p): p is { x: number; y: number } => p !== null)

          if (!valid.length) return null

          const linePath = valid
            .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
            .join(" ")
          const areaPath =
            area && sIdx === 0 && valid.length > 1
              ? `${linePath} L${valid[valid.length - 1].x.toFixed(2)} ${yFor(0).toFixed(2)} L${valid[0].x.toFixed(2)} ${yFor(0).toFixed(2)} Z`
              : null

          const isSecond = sIdx % 2 === 1
          const strokeCls = isSecond ? "stroke-chart-2" : "stroke-chart-1"
          const fillCls = isSecond ? "fill-chart-2" : "fill-chart-1"
          const dotsToRender =
            valid.length <= 40 || alwaysDots ? valid : [valid[valid.length - 1]]
          const dotRadius =
            valid.length <= 40 || alwaysDots ? (valid.length > 16 ? 2.1 : 2.6) : 2.8

          return (
            <g key={s.key}>
              {areaPath && (
                <path d={areaPath} className={cn(fillCls, "opacity-10")} />
              )}
              <path
                d={linePath}
                fill="none"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className={strokeCls}
              />
              {dotsToRender.map((p, idx) => (
                <circle
                  key={idx}
                  cx={p.x}
                  cy={p.y}
                  r={dotRadius}
                  strokeWidth={1.4}
                  className={cn(fillCls, "stroke-card")}
                />
              ))}
            </g>
          )
        })}
      </svg>

      {tipRow && (
        <div
          style={{ left: `${tipLeftPct}%` }}
          className="pointer-events-none absolute top-0.5 min-w-28 -translate-x-1/2 rounded-lg border bg-popover px-2.5 py-1.5 text-[11px] leading-snug whitespace-nowrap text-popover-foreground shadow-md"
        >
          <div className="mb-0.5 text-[10px] text-muted-foreground">
            {fmtFull(tipRow.at, lang)}
          </div>
          <div className="flex flex-col gap-0.5">
            {activeSeries.map((s, sIdx) => {
              const v = tipRow[s.key]
              return (
                <div
                  key={s.key}
                  className="flex items-center justify-between gap-3.5"
                >
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span
                      className={cn(
                        "inline-block size-1.5 rounded-full",
                        sIdx % 2 === 1 ? "bg-chart-2" : "bg-chart-1"
                      )}
                    />
                    {s.label}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {typeof v === "number" && Number.isFinite(v) ? fmtPct(v) : "—"}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
