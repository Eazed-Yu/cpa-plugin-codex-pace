import { useMemo, useState } from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  HistoryIcon,
  SearchIcon,
} from "lucide-react"
import { HistoryNotices } from "@/components/common/runtime-notices"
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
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
}

export function HistoryPage({ state, page, onPageChange }: HistoryPageProps) {
  const { t } = useI18n()
  const [query, setQuery] = useState("")
  const [outcome, setOutcome] = useState<HistoryOutcomeFilter>("all")

  const outcomeItems = useMemo(
    () => [
      { value: "all" as const, label: t("outcomeAll") },
      { value: "observe" as const, label: t("outcomeObserve") },
      { value: "pace" as const, label: t("outcomePace") },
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

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <HistoryNotices state={state} />

      <Card className="gap-0 p-0">
        <div
          role="search"
          className="flex flex-wrap items-center gap-2 border-b px-3.5 py-3"
        >
          <InputGroup className="min-w-48 flex-1 basis-56 sm:max-w-80">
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

          <Select
            items={outcomeItems}
            value={outcome}
            onValueChange={(v) => {
              if (v) {
                setOutcome(v)
                onPageChange(1)
              }
            }}
          >
            <SelectTrigger aria-label={t("filterOutcomeAria")} className="min-w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {outcomeItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
              {t("historyCount", { n: total })}
            </span>
          </div>
        </div>

        {total > 0 ? (
          <>
            <EventsTable events={slice} accounts={state.accounts} />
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
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setQuery("")
                    setOutcome("all")
                    onPageChange(1)
                  }}
                >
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
