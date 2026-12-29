import type { ComponentType, ReactNode } from "react"
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  BanIcon,
  CheckCircle2Icon,
  TimerIcon,
} from "lucide-react"
import { cn } from "cn"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { useI18n } from "@/i18n"
import { fmtDurationShort, fmtFull, nowSec } from "@/lib/format"
import type { AccountCounts, AccountsFilterPreset } from "@/lib/types"

interface StatsCardProps {
  counts: AccountCounts
  onJumpAccounts: (preset: AccountsFilterPreset) => void
}

interface MetricTileProps {
  icon: ComponentType<{ className?: string }>
  iconTone: "success" | "destructive" | "warning" | "info" | "neutral"
  label: string
  value: ReactNode
  valueTone?: "default" | "destructive" | "warning"
  footer: ReactNode
  hoverTitle: string
  hoverDescription: string
  actionHint: string
  onClick: () => void
}

function MetricTile({
  icon: Icon,
  iconTone,
  label,
  value,
  valueTone = "default",
  footer,
  hoverTitle,
  hoverDescription,
  actionHint,
  onClick,
}: MetricTileProps) {
  const iconCls =
    iconTone === "success"
      ? "border-success/25 bg-success/10 text-success"
      : iconTone === "destructive"
        ? "border-destructive/25 bg-destructive/10 text-destructive"
        : iconTone === "warning"
          ? "border-warning/25 bg-warning/10 text-warning"
          : iconTone === "info"
            ? "border-info/25 bg-info/10 text-info"
            : "border-border bg-surface-subtle text-muted-foreground"

  return (
    <HoverCard>
      <HoverCardTrigger
        render={
          <button
            type="button"
            onClick={onClick}
            className="group/tile flex min-w-0 flex-col gap-2.5 px-4 py-3.5 text-left transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none"
          />
        }
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-medium text-muted-foreground">
            {label}
          </span>
          <span
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-md border",
              iconCls
            )}
            aria-hidden="true"
          >
            <Icon className="size-3.5" />
          </span>
        </div>

        <div
          className={cn(
            "text-[26px] leading-none font-bold tabular-nums",
            valueTone === "destructive" && "text-destructive",
            valueTone === "warning" && "text-warning"
          )}
        >
          {value}
        </div>

        <div className="mt-auto flex min-h-5 flex-wrap items-center gap-1.5">
          {footer}
        </div>
      </HoverCardTrigger>

      <HoverCardContent align="start" className="flex flex-col gap-2">
        <div className="flex flex-col gap-1">
          <div className="font-semibold text-foreground">{hoverTitle}</div>
          <p className="leading-relaxed text-muted-foreground">
            {hoverDescription}
          </p>
        </div>
        <div className="flex items-center justify-between border-t pt-1.5 text-[11px] font-medium text-info">
          <span>{actionHint}</span>
          <ArrowUpRightIcon className="size-3 shrink-0" aria-hidden="true" />
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}

export function StatsCard({ counts, onJumpAccounts }: StatsCardProps) {
  const { lang, t } = useI18n()
  const exhausted = counts.shortExhausted + counts.longExhausted
  const stale = counts.stale + counts.unknown + counts.refreshFailed
  const otherUnavailable = Math.max(0, counts.total - counts.available - exhausted)

  const availPct = counts.total > 0 ? (counts.available / counts.total) * 100 : 0
  const exhPct = counts.total > 0 ? (exhausted / counts.total) * 100 : 0
  const otherPct = counts.total > 0 ? (otherUnavailable / counts.total) * 100 : 0

  const nearestDiff =
    counts.nearestReset != null ? Math.max(0, counts.nearestReset - nowSec()) : null

  return (
    <Card className="p-0">
      <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
        <MetricTile
          icon={CheckCircle2Icon}
          iconTone={counts.available > 0 ? "success" : "neutral"}
          label={t("statAvailable")}
          value={
            <>
              {counts.available}
              <span className="ml-1 text-sm font-medium text-muted-foreground">
                / {counts.total}
              </span>
            </>
          }
          footer={
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
              {availPct > 0 && (
                <div
                  style={{ width: `${availPct}%` }}
                  className="h-full bg-success transition-all"
                />
              )}
              {exhPct > 0 && (
                <div
                  style={{ width: `${exhPct}%` }}
                  className="h-full bg-destructive transition-all"
                />
              )}
              {otherPct > 0 && (
                <div
                  style={{ width: `${otherPct}%` }}
                  className="h-full bg-warning/70 transition-all"
                />
              )}
            </div>
          }
          hoverTitle={t("poolBreakdown", {
            avail: counts.available,
            exh: exhausted,
            stale,
          })}
          hoverDescription={t("tipAvailable")}
          actionHint={t("clickToFilter")}
          onClick={() => onJumpAccounts({ status: "available" })}
        />

        <MetricTile
          icon={BanIcon}
          iconTone={exhausted > 0 ? "destructive" : "neutral"}
          label={t("statExhausted")}
          value={exhausted}
          valueTone={exhausted > 0 ? "destructive" : "default"}
          footer={
            exhausted > 0 ? (
              <>
                {counts.shortExhausted > 0 && (
                  <Badge variant="destructive" className="h-5 px-1.5 text-[10.5px]">
                    {t("shortExhaustedShort", { n: counts.shortExhausted })}
                  </Badge>
                )}
                {counts.longExhausted > 0 && (
                  <Badge variant="destructive" className="h-5 px-1.5 text-[10.5px]">
                    {t("longExhaustedShort", { n: counts.longExhausted })}
                  </Badge>
                )}
              </>
            ) : (
              <Badge variant="success" className="h-5 px-1.5 text-[10.5px]">
                {t("statusFresh")}
              </Badge>
            )
          }
          hoverTitle={t("statExhausted")}
          hoverDescription={t("tipExhausted", {
            short: counts.shortExhausted,
            long: counts.longExhausted,
          })}
          actionHint={t("clickToFilter")}
          onClick={() =>
            onJumpAccounts({
              status:
                counts.longExhausted > 0
                  ? "exhausted_long"
                  : counts.shortExhausted > 0
                    ? "exhausted_short"
                    : "all",
            })
          }
        />

        <MetricTile
          icon={AlertCircleIcon}
          iconTone={stale > 0 ? "warning" : "neutral"}
          label={t("statStale")}
          value={stale}
          valueTone={stale > 0 ? "warning" : "default"}
          footer={
            stale > 0 ? (
              <>
                {counts.stale > 0 && (
                  <Badge variant="warning" className="h-5 px-1.5 text-[10.5px]">
                    {t("staleCountShort", { n: counts.stale })}
                  </Badge>
                )}
                {counts.unknown > 0 && (
                  <Badge variant="secondary" className="h-5 px-1.5 text-[10.5px]">
                    {t("unknownCountShort", { n: counts.unknown })}
                  </Badge>
                )}
                {counts.refreshFailed > 0 && (
                  <Badge variant="destructive" className="h-5 px-1.5 text-[10.5px]">
                    {t("failedCountShort", { n: counts.refreshFailed })}
                  </Badge>
                )}
              </>
            ) : (
              <Badge variant="success" className="h-5 px-1.5 text-[10.5px]">
                {t("statusFresh")}
              </Badge>
            )
          }
          hoverTitle={t("statStale")}
          hoverDescription={t("tipStale", {
            stale: counts.stale,
            unknown: counts.unknown,
            failed: counts.refreshFailed,
          })}
          actionHint={t("clickToFilter")}
          onClick={() =>
            onJumpAccounts({
              status:
                counts.refreshFailed > 0
                  ? "refresh_failed"
                  : counts.stale > 0
                    ? "stale"
                    : counts.unknown > 0
                      ? "unknown"
                      : "all",
            })
          }
        />

        <MetricTile
          icon={TimerIcon}
          iconTone={counts.resetsSoon > 0 ? "info" : "neutral"}
          label={t("statReset")}
          value={counts.resetsSoon}
          footer={
            nearestDiff != null ? (
              <Badge variant="info" className="h-5 px-1.5 text-[10.5px] tabular-nums">
                {t("nextNearestReset", {
                  duration: fmtDurationShort(nearestDiff, t),
                })}
              </Badge>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                {t("resetSoonEmpty")}
              </span>
            )
          }
          hoverTitle={
            counts.nearestReset != null
              ? fmtFull(counts.nearestReset, lang)
              : t("statReset")
          }
          hoverDescription={t("tipReset")}
          actionHint={t("clickToFilter")}
          onClick={() =>
            onJumpAccounts({
              status: "all",
              sortKey: "longRemaining",
              sortDir: "asc",
            })
          }
        />
      </div>
    </Card>
  )
}
