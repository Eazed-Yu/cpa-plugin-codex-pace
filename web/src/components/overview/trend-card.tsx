import { useMemo } from "react"
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react"
import { LineChart } from "@/components/common/line-chart"
import { InfoIconTip } from "@/components/common/signal-tag"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useI18n } from "@/i18n"
import { fmtPct } from "@/lib/format"
import type { TrendPoint } from "@/lib/types"

export function TrendCard({ trend }: { trend: TrendPoint[] }) {
  const { t } = useI18n()
  const rows = useMemo(
    () => trend.map((p) => ({ at: p.at, remaining: p.remaining })),
    [trend]
  )
  const series = useMemo(
    () => [{ key: "remaining", label: t("windowLongLabel") }],
    [t]
  )

  const latest = trend.length > 0 ? trend[trend.length - 1].remaining : null
  const prev = trend.length >= 2 ? trend[trend.length - 2].remaining : null
  const delta = latest != null && prev != null ? latest - prev : null

  return (
    <Card className="flex min-h-72 flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5 text-[15px] font-bold">
          <span>{t("trendTitle")}</span>
          <InfoIconTip text={t("trendDesc")} />
        </CardTitle>
        {latest != null && (
          <CardAction>
            <div className="flex items-center gap-1.5">
              <Badge variant="info" className="tabular-nums">
                {t("latestPct", { pct: fmtPct(latest) })}
              </Badge>
              {delta != null && Math.abs(delta) >= 0.5 && (
                <Badge
                  variant={delta > 0 ? "success" : "secondary"}
                  className="tabular-nums"
                >
                  {delta > 0 ? (
                    <TrendingUpIcon data-icon="inline-start" />
                  ) : (
                    <TrendingDownIcon data-icon="inline-start" />
                  )}
                  {delta > 0 ? "+" : ""}
                  {Math.round(delta)}%
                </Badge>
              )}
            </div>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center">
        {trend.length >= 2 ? (
          <LineChart
            rows={rows}
            series={series}
            area
            height={216}
            ariaLabel={t("trendAria", { n: trend.length })}
          />
        ) : (
          <Empty className="py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TrendingUpIcon />
              </EmptyMedia>
              <EmptyTitle>{t("trendEmpty")}</EmptyTitle>
              {trend.length === 1 && (
                <EmptyDescription>
                  {t("trendLatest", { pct: fmtPct(trend[0].remaining) })}
                </EmptyDescription>
              )}
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  )
}
