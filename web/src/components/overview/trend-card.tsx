import { useMemo } from "react"
import { TrendingUpIcon } from "lucide-react"
import { HelpTip } from "@/components/common/help-tip"
import { LineChart } from "@/components/common/line-chart"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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

  return (
    <Card className="flex min-h-76 flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-bold">
          <span>{t("trendTitle")}</span>
          <HelpTip text={t("trendDesc")} />
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center">
        {trend.length >= 2 ? (
          <LineChart
            rows={rows}
            series={series}
            area
            height={224}
            ariaLabel={t("trendAria", { n: trend.length })}
          />
        ) : (
          <Empty className="py-8">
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
