import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AccountDrawer } from "@/components/accounts/account-drawer"
import { AccountsPage } from "@/components/accounts/accounts-page"
import { HistoryPage } from "@/components/history/history-page"
import { AppHeader } from "@/components/layout/app-header"
import { FatalView } from "@/components/layout/fatal-view"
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
import type {
  AccountSortKey,
  AccountsFilterPreset,
  PageId,
  SettingsJumpOptions,
  SortDir,
} from "@/lib/types"

function PaceConsole() {
  const { t } = useI18n()
  const { theme, embedded, toggleTheme } = useTheme()
  const [page, setPage] = useState<PageId>("overview")
  const [historyPage, setHistoryPage] = useState(1)
  const [drawerKey, setDrawerKey] = useState<string | null>(null)
  const [settingsAdvancedOpen, setSettingsAdvancedOpen] = useState(false)

  // Accounts filters lifted so Overview KPI tiles can drill down directly.
  const [acctQuery, setAcctQuery] = useState("")
  const [acctStatus, setAcctStatus] = useState("all")
  const [acctTier, setAcctTier] = useState("all")
  const [acctSortKey, setAcctSortKey] = useState<AccountSortKey>("rank")
  const [acctSortDir, setAcctSortDir] = useState<SortDir>("asc")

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
    if (next === "history") setHistoryPage(1)
    setPage(next)
    window.scrollTo(0, 0)
  }, [])

  const jumpToAccounts = useCallback(
    (preset: AccountsFilterPreset) => {
      if (preset.query !== undefined) setAcctQuery(preset.query)
      else setAcctQuery("")
      if (preset.status !== undefined) setAcctStatus(preset.status)
      if (preset.tier !== undefined) setAcctTier(preset.tier)
      else setAcctTier("all")
      if (preset.sortKey !== undefined) setAcctSortKey(preset.sortKey)
      if (preset.sortDir !== undefined) setAcctSortDir(preset.sortDir)
      navigate("accounts")
    },
    [navigate]
  )

  const jumpToSettings = useCallback(
    (opts?: SettingsJumpOptions) => {
      if (opts?.openAdvanced) setSettingsAdvancedOpen(true)
      navigate("settings")
      if (opts?.section) {
        const targetId = opts.field ?? `settings-${opts.section}`
        window.requestAnimationFrame(() => {
          document.getElementById(targetId)?.scrollIntoView({
            behavior: "smooth",
            block: opts.field ? "center" : "start",
          })
        })
      }
    },
    [navigate]
  )

  const resetAccountFilters = useCallback(() => {
    setAcctQuery("")
    setAcctStatus("all")
    setAcctTier("all")
  }, [])

  const drawerAccount = useMemo(() => {
    if (!drawerKey || !pace.state) return null
    return pace.state.accounts.find((a) => a.key === drawerKey) ?? null
  }, [drawerKey, pace.state])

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
          state={pace.state}
          globalError={pace.globalError}
          hasSyncState={Boolean(pace.state || pace.fatal)}
          syncFailed={syncFailed}
          lastStateAt={pace.lastStateAt}
          page={page}
          showOverviewRefresh={Boolean(
            pace.state?.refreshEnabled && page === "overview"
          )}
          refreshing={pace.refreshing}
          onRefreshAll={() => void pace.refreshQuotas([])}
          onRetrySync={() => void pace.loadState({ userInitiated: true })}
          onJumpSettings={jumpToSettings}
          embedded={embedded}
          theme={theme}
          onToggleTheme={toggleTheme}
        />

        <main id="main" tabIndex={-1} className="w-full pt-4 outline-none">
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
                  onJumpSettings={jumpToSettings}
                  onJumpAccounts={jumpToAccounts}
                  onGoHistory={() => navigate("history")}
                  onOpenAccount={setDrawerKey}
                />
              </TabsContent>

              <TabsContent value="accounts">
                <AccountsPage
                  state={pace.state}
                  query={acctQuery}
                  statusFilter={acctStatus}
                  tierFilter={acctTier}
                  sortKey={acctSortKey}
                  sortDir={acctSortDir}
                  refreshing={pace.refreshing}
                  onQueryChange={setAcctQuery}
                  onStatusChange={setAcctStatus}
                  onTierChange={setAcctTier}
                  onSortChange={(key, dir) => {
                    setAcctSortKey(key)
                    setAcctSortDir(dir)
                  }}
                  onResetFilters={resetAccountFilters}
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
                  onOpenAccount={setDrawerKey}
                />
              </TabsContent>

              <TabsContent value="settings">
                <SettingsPage
                  state={pace.state}
                  draft={pace.draft}
                  savedConfig={pace.savedConfig}
                  dirty={pace.settingsDirty}
                  saving={pace.saving}
                  clearing={pace.clearing}
                  advancedOpen={settingsAdvancedOpen}
                  onAdvancedOpenChange={setSettingsAdvancedOpen}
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
      <TooltipProvider delay={120}>
        <Toaster>
          <PaceConsole />
        </Toaster>
      </TooltipProvider>
    </I18nProvider>
  )
}

export default App
