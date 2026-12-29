import { useMemo } from "react"
import { ListIcon } from "lucide-react"
import { HelpTip } from "@/components/common/help-tip"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Progress } from "@/components/ui/progress"
import { useI18n } from "@/i18n"
import type { DistributionSegment } from "@/lib/types"

export function DistributionCard({
  distribution,
}: {
  distribution: DistributionSegment[]
}) {
  const { t } = useI18n()

  const sorted = useMemo(
    () =>
      [...distribution].sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name)
      ),
    [distribution]
  )
  const total = useMemo(
    () => sorted.reduce((sum, item) => sum + item.count, 0),
    [sorted]
  )

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-bold">
          <span>{t("distributionTitle")}</span>
          <HelpTip text={t("distributionDesc")} />
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {sorted.length > 0 && total > 0 ? (
          <div className="flex max-h-62 flex-col gap-3 overflow-y-auto pr-1">
            {sorted.map((item) => {
              const pct = Math.round((item.count / total) * 100)
              const name = item.name || t("distributionUnknown")
              return (
                <div key={name} className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2.5 text-xs">
                    <span className="min-w-0 truncate text-muted-foreground" title={name}>
                      {name}
                    </span>
                    <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums text-foreground">
                      {t("distributionCount", { n: item.count })}
                      <span className="ml-1 text-[10.5px] font-normal text-muted-foreground">
                        {pct}%
                      </span>
                    </span>
                  </div>
                  <Progress value={Math.max(2, pct)} aria-label={`${name} ${pct}%`} />
                </div>
              )
            })}
          </div>
        ) : (
          <Empty className="py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ListIcon />
              </EmptyMedia>
              <EmptyTitle>{t("distributionEmpty")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  )
}
