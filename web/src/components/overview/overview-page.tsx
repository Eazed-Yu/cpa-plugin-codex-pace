import { useMemo } from "react"
import { ChevronRightIcon, HistoryIcon } from "lucide-react"
import { HelpTip } from "@/components/common/help-tip"
import { RuntimeNotices } from "@/components/common/runtime-notices"
import { EventsTable } from "@/components/history/events-table"
import { Button } from "@/components/ui/button"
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
import { asNum } from "@/lib/api"
import { accountCounts } from "@/lib/runtime"
import type { PaceState } from "@/lib/types"
import { DistributionCard } from "./distribution-card"
import { HeroCard } from "./hero-card"
import { StatsCard } from "./stats-card"
import { TrendCard } from "./trend-card"

interface OverviewPageProps {
  state: PaceState
  onGoSettings: () => void
  onGoHistory: () => void
}

export function OverviewPage({
  state,
  onGoSettings,
  onGoHistory,
}: OverviewPageProps) {
  const { t } = useI18n()
  const counts = useMemo(() => accountCounts(state), [state])
  const recentEvents = useMemo(
    () =>
      [...state.events]
        .sort((a, b) => (asNum(b.at) ?? 0) - (asNum(a.at) ?? 0))
        .slice(0, 5),
    [state.events]
  )

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <RuntimeNotices state={state} />
      <HeroCard state={state} onGoSettings={onGoSettings} />
      <StatsCard counts={counts} />

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <TrendCard trend={state.trend} />
        <DistributionCard distribution={state.distribution} />
      </div>

      <Card className="gap-0 pb-0">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base font-bold">
            <span>{t("recentTitle")}</span>
            <HelpTip text={t("recentDesc")} />
          </CardTitle>
          {recentEvents.length > 0 && (
            <CardAction>
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={onGoHistory}
                className="h-auto p-0 text-xs font-semibold text-info"
              >
                {t("viewAll")}
                <ChevronRightIcon data-icon="inline-end" />
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {recentEvents.length > 0 ? (
            <EventsTable events={recentEvents} accounts={state.accounts} />
          ) : (
            <Empty className="py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HistoryIcon />
                </EmptyMedia>
                <EmptyTitle>{t("recentEmpty")}</EmptyTitle>
                <EmptyDescription>{t("recentEmptyHint")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
