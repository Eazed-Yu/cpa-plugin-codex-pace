import { useMemo, useState } from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  HistoryIcon,
  RotateCcwIcon,
  SearchIcon,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Separator } from "@/components/ui/separator"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useI18n } from "@/i18n"
import { asNum, asText } from "@/lib/api"
import { PAGE_SIZE } from "@/lib/constants"
import { reasonText } from "@/lib/format"
import { eventFallbackText } from "@/lib/runtime"
import type { HistoryOutcomeFilter, PaceState } from "@/lib/types"
import { EventsTable } from "./events-table"

interface HistoryPageProps {
  state: PaceState
  page: number
  onPageChange: (page: number) => void
  onOpenAccount: (key: string) => void
}

export function HistoryPage({
  state,
  page,
  onPageChange,
  onOpenAccount,
}: HistoryPageProps) {
  const { t } = useI18n()
  const [query, setQuery] = useState("")
  const [outcome, setOutcome] = useState<HistoryOutcomeFilter>("all")

  const outcomeItems = useMemo(
    () => [
      { value: "all" as const, label: t("outcomeAll") },
      { value: "pace" as const, label: t("outcomePace") },
      { value: "observe" as const, label: t("outcomeObserve") },
      { value: "fallback" as const, label: t("outcomeFallback") },
      { value: "affinity" as const, label: t("outcomeAffinity") },
      { value: "native" as const, label: t("outcomeNative") },
    ],
    [t]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return state.events
      .filter((e) => {
        if (outcome === "observe" && asText(e.mode) !== "observe") return false
        if (outcome === "pace" && asText(e.mode) !== "pace") return false
        if (outcome === "native" && asText(e.mode) !== "native") return false
        if (outcome === "fallback" && !eventFallbackText(e, t) && e.fallback !== true) {
          return false
        }
        if (outcome === "affinity" && e.affinity !== true) return false
        if (q) {
          const hay = [
            e.model,
            e.recommended,
            e.actual,
            e.reason,
            eventFallbackText(e, t),
            e.mode,
            reasonText(e.reason, true, t),
          ]
            .join(" ")
            .toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => (asNum(b.at) ?? 0) - (asNum(a.at) ?? 0))
  }, [state.events, query, outcome, t])

  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentPage = Math.max(1, Math.min(page, totalPages))
  const from = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1
  const to = Math.min(total, currentPage * PAGE_SIZE)
  const slice = useMemo(
    () => filtered.slice(from === 0 ? 0 : from - 1, to),
    [filtered, from, to]
  )

  const filterActive = query.trim() !== "" || outcome !== "all"

  const resetFilters = () => {
    setQuery("")
    setOutcome("all")
    onPageChange(1)
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card className="gap-0 p-0">
        <div
          role="search"
          className="flex flex-wrap items-center gap-2 border-b px-3.5 py-3"
        >
          <InputGroup className="min-w-44 flex-1 basis-52 sm:max-w-72">
            <InputGroupAddon align="inline-start">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                onPageChange(1)
              }}
              placeholder={t("searchHistory")}
              aria-label={t("searchHistory")}
            />
          </InputGroup>

          <ToggleGroup
            variant="outline"
            spacing={0}
            aria-label={t("filterOutcomeAria")}
            value={[outcome]}
            onValueChange={(vals) => {
              const next = vals[0] as HistoryOutcomeFilter | undefined
              if (next) {
                setOutcome(next)
                onPageChange(1)
              }
            }}
            className="flex-wrap"
          >
            {outcomeItems.map((item) => (
              <ToggleGroupItem
                key={item.value}
                value={item.value}
                size="sm"
                className="px-2.5 text-xs"
              >
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          {filterActive && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="text-muted-foreground"
            >
              <RotateCcwIcon data-icon="inline-start" />
              {t("activeFiltersClear")}
            </Button>
          )}

          <div className="ml-auto flex items-center gap-2">
            <Badge variant="secondary" className="tabular-nums">
              {t("historyCount", { n: total })}
            </Badge>
          </div>
        </div>

        {total > 0 ? (
          <>
            <EventsTable
              events={slice}
              accounts={state.accounts}
              onOpenAccount={onOpenAccount}
            />
            <p className="border-t px-3.5 py-2 text-[11px] text-muted-foreground lg:hidden">
              {t("historyScrollHint")}
            </p>
            <Separator />
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
              <span className="text-xs tabular-nums text-muted-foreground">
                {t("pageInfo", { from, to, total })}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => onPageChange(currentPage - 1)}
                >
                  <ChevronLeftIcon data-icon="inline-start" />
                  {t("prevPage")}
                </Button>
                <span
                  aria-current="page"
                  className="inline-flex h-7 items-center rounded-md bg-info/10 px-2.5 text-xs font-semibold tabular-nums text-info"
                >
                  {t("pageNumber", { page: currentPage, pages: totalPages })}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => onPageChange(currentPage + 1)}
                >
                  {t("nextPage")}
                  <ChevronRightIcon data-icon="inline-end" />
                </Button>
              </div>
            </div>
          </>
        ) : (
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                {filterActive && state.events.length > 0 ? (
                  <SearchIcon />
                ) : (
                  <HistoryIcon />
                )}
              </EmptyMedia>
              <EmptyTitle>
                {filterActive && state.events.length > 0
                  ? t("historyEmptyTitle")
                  : t("recentEmpty")}
              </EmptyTitle>
              {!(filterActive && state.events.length > 0) && (
                <EmptyDescription>{t("recentEmptyHint")}</EmptyDescription>
              )}
            </EmptyHeader>
            {filterActive && state.events.length > 0 && (
              <EmptyContent>
                <Button type="button" variant="outline" onClick={resetFilters}>
                  {t("clearFilters")}
                </Button>
              </EmptyContent>
            )}
          </Empty>
        )}
      </Card>
    </div>
  )
}
