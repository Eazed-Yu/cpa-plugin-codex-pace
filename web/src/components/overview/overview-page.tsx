import { useMemo } from "react"
import { ChevronRightIcon, HistoryIcon } from "lucide-react"
import { InfoIconTip } from "@/components/common/signal-tag"
import { EventsTable } from "@/components/history/events-table"
import { Badge } from "@/components/ui/badge"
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
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useI18n } from "@/i18n"
import { asNum } from "@/lib/api"
import { accountCounts } from "@/lib/runtime"
import type {
  AccountsFilterPreset,
  PaceState,
  SettingsJumpOptions,
} from "@/lib/types"
import { DistributionCard } from "./distribution-card"
import { HeroCard } from "./hero-card"
import { StatsCard } from "./stats-card"
import { TrendCard } from "./trend-card"

interface OverviewPageProps {
  state: PaceState
  onJumpSettings: (opts?: SettingsJumpOptions) => void
  onJumpAccounts: (preset: AccountsFilterPreset) => void
  onGoHistory: () => void
  onOpenAccount: (key: string) => void
}

export function OverviewPage({
  state,
  onJumpSettings,
  onJumpAccounts,
  onGoHistory,
  onOpenAccount,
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
    <div className="flex min-w-0 flex-col gap-4">
      <HeroCard state={state} onJumpSettings={onJumpSettings} />
      <StatsCard counts={counts} onJumpAccounts={onJumpAccounts} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        <TrendCard trend={state.trend} />
        <DistributionCard
          distribution={state.distribution}
          accounts={state.accounts}
          onOpenAccount={onOpenAccount}
        />
      </div>

      <Card className="gap-0 pb-0">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-[15px] font-bold">
            <span>{t("recentTitle")}</span>
            <InfoIconTip text={t("recentDesc")} />
            {state.events.length > 0 && (
              <Badge variant="secondary" className="tabular-nums">
                {state.events.length}
              </Badge>
            )}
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
            <EventsTable
              events={recentEvents}
              accounts={state.accounts}
              onOpenAccount={onOpenAccount}
            />
          ) : (
            <Empty className="py-8">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HistoryIcon />
                </EmptyMedia>
                <EmptyTitle>{t("recentEmpty")}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
