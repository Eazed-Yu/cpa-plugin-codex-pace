import { useMemo } from "react"
import {
  AlertTriangleIcon,
  RefreshCwIcon,
  TrendingUpIcon,
  UsersIcon,
  XIcon,
} from "lucide-react"
import { LineChart } from "@/components/common/line-chart"
import { InfoIconTip, SignalTag } from "@/components/common/signal-tag"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { useI18n } from "@/i18n"
import { planText, reasonText, statusText, statusTone } from "@/lib/format"
import type { AccountRow, HistoryPoint, PaceConfig } from "@/lib/types"
import { AccountFacts } from "./account-facts"
import { AccountPaceFormula, AccountWindowCard } from "./account-window-card"

interface AccountDrawerProps {
  open: boolean
  account: AccountRow | null
  config: PaceConfig
  refreshEnabled: boolean
  refreshing: boolean
  historyLoading: boolean
  historyError: unknown
  historyPoints: HistoryPoint[]
  onOpenChange: (open: boolean) => void
  onRefreshAccount: (key: string) => void
  onRetryHistory: () => void
}

export function AccountDrawer({
  open,
  account,
  config,
  refreshEnabled,
  refreshing,
  historyLoading,
  historyError,
  historyPoints,
  onOpenChange,
  onRefreshAccount,
  onRetryHistory,
}: AccountDrawerProps) {
  const { t } = useI18n()

  const chartRows = useMemo(
    () => historyPoints.map((p) => ({ at: p.at, short: p.short, long: p.long })),
    [historyPoints]
  )
  const chartSeries = useMemo(
    () => [
      { key: "short", label: t("windowShortLabel") },
      { key: "long", label: t("windowLongLabel") },
    ],
    [t]
  )

  const hasShort = historyPoints.some((p) => p.short != null)
  const hasLong = historyPoints.some((p) => p.long != null)
  const hasAnyPoints = hasShort || hasLong
  const reason = account ? reasonText(account.reason, false, t) : ""

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full max-w-none gap-0 sm:max-w-[520px]"
      >
        <SheetHeader className="pace-drawer-header flex-row items-start justify-between gap-3 border-b bg-card px-5 py-4">
          <div className="flex min-w-0 flex-col gap-2">
            <SheetTitle className="text-lg font-bold break-words">
              {account ? account.name : t("drawerMissingTitle")}
            </SheetTitle>
            {account ? (
              <SheetDescription className="flex flex-wrap items-center gap-1.5">
                {account.plan && (
                  <Badge variant="outline" className="rounded-md font-semibold">
                    {planText(account.plan)}
                  </Badge>
                )}
                <SignalTag
                  label={statusText(account.status, t)}
                  tone={statusTone(account.status)}
                  dot={!account.failure}
                  icon={account.failure ? AlertTriangleIcon : undefined}
                  hoverTitle={statusText(account.status, t)}
                  hoverDescription={reason || t("noneRecorded")}
                  hoverMeta={
                    account.failure ? (
                      <div className="rounded-md bg-destructive/10 px-2 py-1 font-mono text-[11px] text-destructive">
                        {t("factFailure")}: {account.failure}
                      </div>
                    ) : undefined
                  }
                  className="h-5.5 px-2 text-[11px]"
                />
                {account.priority != null && (
                  <Badge
                    variant="secondary"
                    className="rounded-md font-mono text-[11px]"
                  >
                    P{account.priority}
                  </Badge>
                )}
              </SheetDescription>
            ) : (
              <SheetDescription className="sr-only">
                {t("drawerMissingTitle")}
              </SheetDescription>
            )}
          </div>
          <SheetClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("close")}
                title={t("close")}
              />
            }
          >
            <XIcon />
          </SheetClose>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto bg-card px-5 py-4">
          {!account ? (
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersIcon />
                </EmptyMedia>
                <EmptyTitle>{t("drawerMissingTitle")}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <AccountWindowCard win={account.short} kind="short" config={config} />
                <AccountWindowCard win={account.long} kind="long" config={config} />
              </div>

              <section className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  <span>{t("colRank")}</span>
                  <InfoIconTip text={t("tipRank", { min: config.minimumHours })} />
                </div>
                <div className="rounded-lg border bg-popover px-3 py-2.5">
                  <AccountPaceFormula account={account} config={config} />
                </div>
              </section>

              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {t("drawerHistoryTitle")}
                  </span>
                  {hasAnyPoints && !historyLoading && !historyError && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                      {hasShort && (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2 rounded-xs bg-chart-1" />
                          {t("windowShortLabel")}
                        </span>
                      )}
                      {hasLong && (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2 rounded-xs bg-chart-2" />
                          {t("windowLongLabel")}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex min-h-44 flex-col justify-center rounded-lg border bg-popover p-2.5">
                  {historyLoading ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                      <Spinner />
                      <span>{t("drawerHistoryLoading")}</span>
                    </div>
                  ) : historyError ? (
                    <div className="flex flex-col items-center justify-center gap-2.5 py-8 text-xs text-destructive">
                      <span>{t("drawerHistoryError")}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onRetryHistory}
                      >
                        <RefreshCwIcon data-icon="inline-start" />
                        {t("retry")}
                      </Button>
                    </div>
                  ) : !hasAnyPoints ? (
                    <Empty className="py-6">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <TrendingUpIcon />
                        </EmptyMedia>
                        <EmptyTitle>{t("drawerHistoryEmpty")}</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  ) : (
                    <LineChart
                      rows={chartRows}
                      series={chartSeries}
                      height={176}
                      alwaysDots
                      ariaLabel={`${t("drawerHistoryTitle")} · ${t("trendAria", { n: historyPoints.length })}`}
                    />
                  )}
                </div>
              </section>

              <AccountFacts account={account} />
            </>
          )}
        </div>

        <SheetFooter className="flex-row items-center justify-end gap-2 border-t bg-surface-subtle px-5 py-3">
          {refreshEnabled && (
            <Button
              type="button"
              variant="outline"
              disabled={!account || refreshing}
              onClick={() => {
                if (account) onRefreshAccount(account.key)
              }}
            >
              {refreshing ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <RefreshCwIcon data-icon="inline-start" />
              )}
              {t("refreshDrawer")}
            </Button>
          )}
          <SheetClose render={<Button type="button" variant="secondary" />}>
            {t("close")}
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
