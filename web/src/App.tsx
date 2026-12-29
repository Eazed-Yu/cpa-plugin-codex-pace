import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AccountDrawer } from "@/components/accounts/account-drawer"
import { AccountsPage } from "@/components/accounts/accounts-page"
import { HistoryPage } from "@/components/history/history-page"
import { AppHeader } from "@/components/layout/app-header"
import { FatalView } from "@/components/layout/fatal-view"
import { GlobalErrorBanner } from "@/components/layout/global-error-banner"
import { OverviewPage } from "@/components/overview/overview-page"
import { SettingsPage } from "@/components/settings/settings-page"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useAccountHistory } from "@/hooks/use-account-history"
import { usePaceState } from "@/hooks/use-pace-state"
import { useTheme } from "@/hooks/use-theme"
import { I18nProvider, useI18n } from "@/i18n"
import type { PageId } from "@/lib/types"

function PaceConsole() {
  const { t } = useI18n()
  const { theme, embedded, toggleTheme } = useTheme()
  const [page, setPage] = useState<PageId>("overview")
  const [historyPage, setHistoryPage] = useState(1)
  const [drawerKey, setDrawerKey] = useState<string | null>(null)

  const drawerKeyRef = useRef(drawerKey)
  const history = useAccountHistory(drawerKey)
  const reloadHistoryRef = useRef(history.reload)

  useEffect(() => {
    drawerKeyRef.current = drawerKey
    reloadHistoryRef.current = history.reload
  })

  const pace = usePaceState({
    onRefreshed: (keys) => {
      const openKey = drawerKeyRef.current
      if (openKey && (keys.length === 0 || keys.includes(openKey))) {
        reloadHistoryRef.current()
      }
    },
    onCleared: () => {
      setHistoryPage(1)
      if (drawerKeyRef.current) {
        reloadHistoryRef.current()
      }
    },
  })

  const navigate = useCallback((next: PageId) => {
    setPage((prev) => {
      if (prev !== next) window.scrollTo(0, 0)
      return next
    })
  }, [])

  const drawerAccount = useMemo(() => {
    if (!drawerKey || !pace.state) return null
    return pace.state.accounts.find((a) => a.key === drawerKey) ?? null
  }, [drawerKey, pace.state])

  const ready = Boolean(pace.state)
  const syncFailed = Boolean(
    pace.globalError || pace.fatal || (pace.state && !pace.state.rosterFresh)
  )

  return (
    <div className="pace-app-shell">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:rounded-md focus:bg-primary focus:px-3.5 focus:py-2 focus:text-primary-foreground"
      >
        {t("skip")}
      </a>

      <Tabs
        value={page}
        onValueChange={(value) => {
          if (
            value === "overview" ||
            value === "accounts" ||
            value === "history" ||
            value === "settings"
          ) {
            navigate(value)
          }
        }}
        className="gap-0"
      >
        <AppHeader
          ready={ready}
          hasSyncState={ready || Boolean(pace.fatal)}
          syncFailed={syncFailed}
          lastStateAt={pace.lastStateAt}
          page={page}
          showOverviewRefresh={Boolean(
            pace.state?.refreshEnabled && page === "overview"
          )}
          refreshing={pace.refreshing}
          onRefreshAll={() => void pace.refreshQuotas([])}
          embedded={embedded}
          theme={theme}
          onToggleTheme={toggleTheme}
        />

        <main id="main" tabIndex={-1} className="w-full pt-5 outline-none">
          {pace.state && pace.globalError && (
            <GlobalErrorBanner
              error={pace.globalError}
              onRetry={() => void pace.loadState({ userInitiated: true })}
            />
          )}

          {!pace.state && pace.booting && (
            <div className="flex min-h-[44vh] flex-col items-center justify-center gap-2.5 text-xs text-muted-foreground">
              <Spinner className="size-6 text-info" />
              <p>{t("boot")}</p>
            </div>
          )}

          {!pace.state && !pace.booting && pace.fatal && (
            <FatalView
              error={pace.fatal}
              onRetry={() => void pace.loadState({ userInitiated: true })}
              onConnectWithKey={pace.connectWithTemporaryKey}
            />
          )}

          {pace.state && (
            <>
              <TabsContent value="overview">
                <OverviewPage
                  state={pace.state}
                  onGoSettings={() => navigate("settings")}
                  onGoHistory={() => navigate("history")}
                />
              </TabsContent>

              <TabsContent value="accounts">
                <AccountsPage
                  state={pace.state}
                  refreshing={pace.refreshing}
                  onRefresh={(keys) => void pace.refreshQuotas(keys)}
                  onReload={() => void pace.loadState({ userInitiated: true })}
                  onOpenAccount={setDrawerKey}
                />
              </TabsContent>

              <TabsContent value="history">
                <HistoryPage
                  state={pace.state}
                  page={historyPage}
                  onPageChange={setHistoryPage}
                />
              </TabsContent>

              <TabsContent value="settings">
                <SettingsPage
                  state={pace.state}
                  draft={pace.draft}
                  dirty={pace.settingsDirty}
                  saving={pace.saving}
                  clearing={pace.clearing}
                  onUpdateDraft={pace.updateDraft}
                  onDiscard={pace.discardSettings}
                  onSave={() => void pace.saveSettings()}
                  onClearHistory={() => void pace.clearHistory()}
                />
              </TabsContent>

              <AccountDrawer
                open={drawerKey !== null}
                account={drawerAccount}
                config={pace.state.config}
                refreshEnabled={pace.state.refreshEnabled}
                refreshing={pace.refreshing}
                historyLoading={history.loading}
                historyError={history.error}
                historyPoints={history.points}
                onOpenChange={(open) => {
                  if (!open) setDrawerKey(null)
                }}
                onRefreshAccount={(key) => void pace.refreshQuotas([key])}
                onRetryHistory={history.reload}
              />
            </>
          )}
        </main>
      </Tabs>
    </div>
  )
}

export function App() {
  return (
    <I18nProvider>
      <TooltipProvider delay={150}>
        <Toaster>
          <PaceConsole />
        </Toaster>
      </TooltipProvider>
    </I18nProvider>
  )
}

export default App
