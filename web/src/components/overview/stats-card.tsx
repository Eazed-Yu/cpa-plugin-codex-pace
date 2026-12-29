import { cn } from "cn"
import { HelpTip } from "@/components/common/help-tip"
import { Card } from "@/components/ui/card"
import { useI18n } from "@/i18n"
import type { AccountCounts } from "@/lib/types"

interface StatsCardProps {
  counts: AccountCounts
}

interface StatCellProps {
  label: string
  help: string
  tone?: "default" | "warning" | "destructive"
  children: React.ReactNode
}

function StatCell({ label, help, tone = "default", children }: StatCellProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-5 py-4">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span>{label}</span>
        <HelpTip text={help} />
      </div>
      <div
        className={cn(
          "text-[26px] leading-tight font-bold tabular-nums",
          tone === "destructive" && "text-destructive",
          tone === "warning" && "text-warning"
        )}
      >
        {children}
      </div>
    </div>
  )
}

export function StatsCard({ counts }: StatsCardProps) {
  const { t } = useI18n()
  const exhausted = counts.shortExhausted + counts.longExhausted
  const stale = counts.stale + counts.unknown + counts.refreshFailed

  return (
    <Card className="p-0">
      <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
        <StatCell label={t("statAvailable")} help={t("tipAvailable")}>
          {counts.available}
          <span className="ml-1 text-[15px] font-medium text-muted-foreground">
            / {counts.total}
          </span>
        </StatCell>

        <StatCell
          label={t("statExhausted")}
          help={t("tipExhausted", {
            short: counts.shortExhausted,
            long: counts.longExhausted,
          })}
          tone={exhausted > 0 ? "destructive" : "default"}
        >
          {exhausted}
        </StatCell>

        <StatCell
          label={t("statStale")}
          help={t("tipStale", {
            stale: counts.stale,
            unknown: counts.unknown,
            failed: counts.refreshFailed,
          })}
          tone={stale > 0 ? "warning" : "default"}
        >
          {stale}
        </StatCell>

        <StatCell label={t("statReset")} help={t("tipReset")}>
          {counts.resetsSoon}
        </StatCell>
      </div>
    </Card>
  )
}
