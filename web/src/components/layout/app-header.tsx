import { MoonIcon, RefreshCwIcon, SunIcon } from "lucide-react"
import { cn } from "cn"
import { StatusStrip } from "@/components/common/status-strip"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useI18n } from "@/i18n"
import { fmtFull } from "@/lib/format"
import type {
  ApiError,
  PaceState,
  PageId,
  SettingsJumpOptions,
  ThemeMode,
} from "@/lib/types"

interface AppHeaderProps {
  state: PaceState | null
  globalError: ApiError | null
  hasSyncState: boolean
  syncFailed: boolean
  lastStateAt: number
  page: PageId
  showOverviewRefresh: boolean
  refreshing: boolean
  onRefreshAll: () => void
  onRetrySync: () => void
  onJumpSettings: (opts?: SettingsJumpOptions) => void
  embedded: boolean
  theme: ThemeMode
  onToggleTheme: () => void
}

const NAV_ITEMS: ReadonlyArray<{
  id: PageId
  labelKey: "navOverview" | "navAccounts" | "navHistory" | "navSettings"
}> = [
  { id: "overview", labelKey: "navOverview" },
  { id: "accounts", labelKey: "navAccounts" },
  { id: "history", labelKey: "navHistory" },
  { id: "settings", labelKey: "navSettings" },
]

export function AppHeader({
  state,
  globalError,
  hasSyncState,
  syncFailed,
  lastStateAt,
  showOverviewRefresh,
  refreshing,
  onRefreshAll,
  onRetrySync,
  onJumpSettings,
  embedded,
  theme,
  onToggleTheme,
}: AppHeaderProps) {
  const { lang, t, toggleLanguage } = useI18n()
  const ready = Boolean(state)
  const syncTime = lastStateAt ? fmtFull(Math.floor(lastStateAt / 1000), lang) : ""

  return (
    <header className="relative flex flex-wrap items-center gap-x-3.5 gap-y-4">
      <div className="flex basis-full flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pr-20 sm:pr-24">
          <h1 className="text-[26px] leading-tight font-bold tracking-tight sm:text-[28px]">
            {t("appName")}
          </h1>

          {hasSyncState && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onRetrySync}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      syncFailed
                        ? "border-warning/30 bg-warning/10 text-warning"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        syncFailed ? "bg-warning" : "bg-success"
                      )}
                    />
                    <span>{syncFailed ? t("syncStale") : t("syncOk")}</span>
                  </button>
                }
              />
              <TooltipContent>
                {syncTime ? `${syncTime} · ${t("clickToRetry")}` : t("clickToRetry")}
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {state && (
          <StatusStrip
            state={state}
            globalError={globalError}
            lastStateAt={lastStateAt}
            onRetrySync={onRetrySync}
            onJumpSettings={onJumpSettings}
          />
        )}
      </div>

      {ready && (
        <TabsList
          aria-label="Codex Pace"
          className="grid h-9 w-full grid-cols-4 rounded-full border border-border bg-tab-track p-[3px] sm:w-auto"
        >
          {NAV_ITEMS.map((item) => (
            <TabsTrigger
              key={item.id}
              value={item.id}
              className="h-full rounded-full px-3 text-[13px] data-active:bg-popover data-active:shadow-xs sm:px-4"
            >
              {t(item.labelKey)}
            </TabsTrigger>
          ))}
        </TabsList>
      )}

      {ready && showOverviewRefresh && (
        <Button
          type="button"
          size="lg"
          disabled={refreshing}
          onClick={onRefreshAll}
          className="sm:ml-auto"
        >
          {refreshing ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <RefreshCwIcon data-icon="inline-start" />
          )}
          {t("refreshAll")}
        </Button>
      )}

      {!embedded && (
        <div className="absolute top-0 right-0 flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggleLanguage}
            title={t("switchLang")}
            aria-label={t("switchLang")}
            className="min-w-9 text-xs font-semibold"
          >
            {lang === "zh" ? "EN" : "中文"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleTheme}
            title={t("switchTheme")}
            aria-label={t("switchTheme")}
          >
            {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          </Button>
        </div>
      )}
    </header>
  )
}
