import { useMemo } from "react"
import { ListIcon } from "lucide-react"
import { cn } from "cn"
import { InfoIconTip } from "@/components/common/signal-tag"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useI18n } from "@/i18n"
import type { AccountRow, DistributionSegment } from "@/lib/types"

const SEGMENT_COLORS = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
] as const

interface DistributionCardProps {
  distribution: DistributionSegment[]
  accounts: AccountRow[]
  onOpenAccount: (key: string) => void
}

export function DistributionCard({
  distribution,
  accounts,
  onOpenAccount,
}: DistributionCardProps) {
  const { t } = useI18n()

  const keyByName = useMemo(() => {
    const map = new Map<string, string | null>()
    for (const a of accounts) {
      if (!map.has(a.name)) map.set(a.name, a.key)
      else map.set(a.name, null)
    }
    return map
  }, [accounts])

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
        <CardTitle className="flex items-center gap-1.5 text-[15px] font-bold">
          <span>{t("distributionTitle")}</span>
          <InfoIconTip text={t("distributionDesc")} />
        </CardTitle>
        {total > 0 && (
          <CardAction>
            <Badge variant="secondary" className="tabular-nums">
              {t("distributionCount", { n: total })}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3.5">
        {sorted.length > 0 && total > 0 ? (
          <>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
              {sorted.map((item, idx) => {
                const pct = (item.count / total) * 100
                const name = item.name || t("distributionUnknown")
                const color = SEGMENT_COLORS[idx % SEGMENT_COLORS.length]
                return (
                  <Tooltip key={name}>
                    <TooltipTrigger
                      render={
                        <div
                          style={{ width: `${Math.max(2, pct)}%` }}
                          className={cn(
                            "h-full transition-all first:rounded-l-full last:rounded-r-full",
                            color
                          )}
                        />
                      }
                    />
                    <TooltipContent className="tabular-nums">
                      {name} · {t("distributionCount", { n: item.count })} (
                      {Math.round(pct)}%)
                    </TooltipContent>
                  </Tooltip>
                )
              })}
            </div>

            <div className="flex max-h-52 flex-col gap-1.5 overflow-y-auto pr-1">
              {sorted.map((item, idx) => {
                const pct = Math.round((item.count / total) * 100)
                const name = item.name || t("distributionUnknown")
                const accountKey = keyByName.get(item.name) ?? null
                const color = SEGMENT_COLORS[idx % SEGMENT_COLORS.length]

                const inner = (
                  <>
                    <span
                      className={cn("size-2 shrink-0 rounded-full", color)}
                      aria-hidden="true"
                    />
                    <span
                      className="min-w-0 flex-1 truncate text-left text-xs text-foreground"
                      title={name}
                    >
                      {name}
                    </span>
                    <span className="shrink-0 font-mono text-[11.5px] font-semibold tabular-nums text-foreground">
                      {item.count}
                    </span>
                    <span className="w-8 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                      {pct}%
                    </span>
                  </>
                )

                return accountKey ? (
                  <button
                    key={name}
                    type="button"
                    onClick={() => onOpenAccount(accountKey)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  >
                    {inner}
                  </button>
                ) : (
                  <div
                    key={name}
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5"
                  >
                    {inner}
                  </div>
                )
              })}
            </div>
          </>
        ) : (
          <Empty className="py-6">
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
