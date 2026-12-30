import { useMemo, useState } from "react"
import { RefreshCwIcon, SearchIcon, UsersIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useI18n } from "@/i18n"
import { ACCOUNT_STATUS_FILTERS } from "@/lib/constants"
import { dateLocale, nowSec, reasonText, sourceText, statusText } from "@/lib/format"
import { isAvailableAccount, upcomingReset } from "@/lib/runtime"
import type {
  AccountRow,
  AccountSortKey,
  PaceState,
  SortDir,
} from "@/lib/types"
import { AccountsTable } from "./accounts-table"
import { AccountsToolbar } from "./accounts-toolbar"

interface AccountsPageProps {
  state: PaceState
  query: string
  statusFilter: string
  tierFilter: string
  sortKey: AccountSortKey
  sortDir: SortDir
  refreshing: boolean
  onQueryChange: (value: string) => void
  onStatusChange: (value: string) => void
  onTierChange: (value: string) => void
  onSortChange: (key: AccountSortKey, dir: SortDir) => void
  onResetFilters: () => void
  onRefresh: (keys: string[]) => void
  onReload: () => void
  onOpenAccount: (key: string) => void
}

function defaultSortDir(key: AccountSortKey): SortDir {
  return key === "rank" || key === "name" || key === "status" ? "asc" : "desc"
}

export function AccountsPage({
  state,
  query,
  statusFilter,
  tierFilter,
  sortKey,
  sortDir,
  refreshing,
  onQueryChange,
  onStatusChange,
  onTierChange,
  onSortChange,
  onResetFilters,
  onRefresh,
  onReload,
  onOpenAccount,
}: AccountsPageProps) {
  const { lang, t } = useI18n()
  const [selectedRaw, setSelectedRaw] = useState<Set<string>>(() => new Set())

  const validKeys = useMemo(
    () => new Set(state.accounts.map((a) => a.key)),
    [state.accounts]
  )

  const selectedKeys = useMemo(() => {
    const pruned = new Set<string>()
    for (const k of selectedRaw) {
      if (validKeys.has(k)) pruned.add(k)
    }
    return pruned
  }, [selectedRaw, validKeys])

  const priorities = useMemo(() => {
    const set = new Set<number>()
    for (const a of state.accounts) {
      if (a.priority != null) set.add(a.priority)
    }
    return [...set].sort((a, b) => b - a)
  }, [state.accounts])

  const effectiveTier =
    tierFilter !== "all" && !priorities.includes(Number(tierFilter))
      ? "all"
      : tierFilter

  const topPriority = priorities.length > 0 ? priorities[0] : null
  const hasActiveFilters =
    query.trim() !== "" || statusFilter !== "all" || effectiveTier !== "all"

  const statusItems = useMemo(
    () =>
      ACCOUNT_STATUS_FILTERS.map((s) => ({ value: s, label: statusText(s, t) })),
    [t]
  )

  const tierItems = useMemo(
    () => [
      { value: "all", label: t("filterTierAll") },
      ...priorities.map((p) => ({
        value: String(p),
        label: t("tierOption", { p }),
      })),
    ],
    [priorities, t]
  )

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase()
    const now = nowSec()
    const list = state.accounts.filter((a) => {
      if (statusFilter === "available") {
        if (!isAvailableAccount(a)) return false
      } else if (statusFilter === "exhausted") {
        if (a.status !== "exhausted_short" && a.status !== "exhausted_long") return false
      } else if (statusFilter === "outdated") {
        if (!["stale", "unknown", "refresh_failed"].includes(a.status)) return false
      } else if (statusFilter === "reset_soon") {
        if (upcomingReset(a, now) == null) return false
      } else if (statusFilter !== "all" && a.status !== statusFilter) {
        return false
      }
      if (effectiveTier !== "all") {
        if (a.priority == null || String(a.priority) !== effectiveTier) return false
      }
      if (q) {
        const hay = [
          a.name,
          a.key,
          a.plan,
          reasonText(a.reason, false, t),
          sourceText(a.source, t),
        ]
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    const locale = dateLocale(lang)
    const mul = sortDir === "desc" ? -1 : 1
    const sortVal = (a: AccountRow): string | number | null => {
      switch (sortKey) {
        case "name":
          return a.name.toLowerCase()
        case "rank":
          return a.rank != null && a.rank > 0 ? a.rank : null
        case "shortRemaining":
          return a.short?.remaining ?? null
        case "longRemaining":
          return a.long?.remaining ?? null
        case "status":
          return statusText(a.status, t).toLowerCase()
        case "priority":
          return a.priority
        case "updated":
          return a.updated
      }
    }

    return [...list].sort((a, b) => {
      const va = sortVal(a)
      const vb = sortVal(b)
      const aNull = va == null || va === ""
      const bNull = vb == null || vb === ""
      if (aNull && bNull) return a.name.localeCompare(b.name, locale)
      if (aNull) return 1
      if (bNull) return -1
      const cmp =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), locale)
      if (cmp === 0) return a.name.localeCompare(b.name, locale)
      return cmp * mul
    })
  }, [state.accounts, query, statusFilter, effectiveTier, sortKey, sortDir, lang, t])

  const handleSort = (key: AccountSortKey) => {
    if (sortKey === key) {
      onSortChange(key, sortDir === "asc" ? "desc" : "asc")
    } else {
      onSortChange(key, defaultSortDir(key))
    }
  }

  const handleToggleSelect = (key: string, checked: boolean) => {
    setSelectedRaw((prev) => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  const handleToggleSelectAll = (checked: boolean) => {
    setSelectedRaw((prev) => {
      const next = new Set(prev)
      for (const a of filteredAndSorted) {
        if (checked) next.add(a.key)
        else next.delete(a.key)
      }
      return next
    })
  }

  const handleRefreshSelected = () => {
    const keys = [...selectedKeys]
    if (!keys.length) return
    onRefresh(keys)
    setSelectedRaw((prev) => {
      const next = new Set(prev)
      for (const k of keys) next.delete(k)
      return next
    })
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card className="gap-0 p-0">
        <AccountsToolbar
          query={query}
          statusFilter={statusFilter}
          tierFilter={effectiveTier}
          statusItems={statusItems}
          tierItems={tierItems}
          shownCount={filteredAndSorted.length}
          totalCount={state.accounts.length}
          selectedCount={selectedKeys.size}
          hasActiveFilters={hasActiveFilters}
          refreshEnabled={state.refreshEnabled}
          refreshing={refreshing}
          onQueryChange={onQueryChange}
          onStatusChange={onStatusChange}
          onTierChange={onTierChange}
          onResetFilters={onResetFilters}
          onRefreshSelected={handleRefreshSelected}
          onRefreshAll={() => onRefresh([])}
        />

        {filteredAndSorted.length > 0 ? (
          <>
            <AccountsTable
              accounts={filteredAndSorted}
              topPriority={topPriority}
              config={state.config}
              refreshEnabled={state.refreshEnabled}
              refreshing={refreshing}
              sortKey={sortKey}
              sortDir={sortDir}
              selectedKeys={selectedKeys}
              onSort={handleSort}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAll={handleToggleSelectAll}
              onOpenAccount={onOpenAccount}
              onRefreshAccount={(key) => onRefresh([key])}
            />
            <p className="border-t px-3.5 py-2 text-[11px] text-muted-foreground lg:hidden">
              {t("scrollHint")}
            </p>
          </>
        ) : state.accounts.length === 0 ? (
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UsersIcon />
              </EmptyMedia>
              <EmptyTitle>{t("emptyAccountsTitle")}</EmptyTitle>
              <EmptyDescription>{t("emptyAccountsText")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" variant="outline" onClick={onReload}>
                <RefreshCwIcon data-icon="inline-start" />
                {t("retryLoad")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchIcon />
              </EmptyMedia>
              <EmptyTitle>{t("emptyFilteredTitle")}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" variant="outline" onClick={onResetFilters}>
                {t("clearFilters")}
              </Button>
            </EmptyContent>
          </Empty>
        )}
      </Card>
    </div>
  )
}
