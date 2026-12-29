import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  RefreshCwIcon,
} from "lucide-react"
import { cn } from "cn"
import { HelpTip } from "@/components/common/help-tip"
import { QuotaMeter } from "@/components/common/quota-meter"
import { StatusBadge } from "@/components/common/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useI18n, type TranslationKey } from "@/i18n"
import {
  fmtAgo,
  fmtFull,
  fmtScore,
  planText,
  reasonText,
  statusText,
} from "@/lib/format"
import type { AccountRow, AccountSortKey, PaceConfig, SortDir } from "@/lib/types"

interface AccountsTableProps {
  accounts: AccountRow[]
  topPriority: number | null
  config: PaceConfig
  refreshEnabled: boolean
  refreshing: boolean
  sortKey: AccountSortKey
  sortDir: SortDir
  selectedKeys: Set<string>
  onSort: (key: AccountSortKey) => void
  onToggleSelect: (key: string, checked: boolean) => void
  onToggleSelectAll: (checked: boolean) => void
  onOpenAccount: (key: string) => void
  onRefreshAccount: (key: string) => void
}

const COLUMNS: ReadonlyArray<{
  key: AccountSortKey
  label: TranslationKey
  tip?: TranslationKey
}> = [
  { key: "name", label: "colAccount" },
  { key: "rank", label: "colRank", tip: "tipRank" },
  { key: "shortRemaining", label: "windowShortLabel", tip: "tipShort" },
  { key: "longRemaining", label: "windowLongLabel", tip: "tipLong" },
  { key: "status", label: "colStatus", tip: "tipStatus" },
  { key: "priority", label: "colPriority", tip: "tipPriority" },
  { key: "updated", label: "factUpdated" },
]

export function AccountsTable({
  accounts,
  topPriority,
  config,
  refreshEnabled,
  refreshing,
  sortKey,
  sortDir,
  selectedKeys,
  onSort,
  onToggleSelect,
  onToggleSelectAll,
  onOpenAccount,
  onRefreshAccount,
}: AccountsTableProps) {
  const { lang, t } = useI18n()

  const visibleSelectedCount = accounts.reduce(
    (sum, a) => sum + (selectedKeys.has(a.key) ? 1 : 0),
    0
  )
  const allSelected = accounts.length > 0 && visibleSelectedCount === accounts.length
  const someSelected = visibleSelectedCount > 0 && !allSelected
  const shortLow = config.protect ? config.threshold : 10

  return (
    <Table className="min-w-[960px] text-xs">
      <TableCaption className="sr-only">{t("navAccounts")}</TableCaption>
      <TableHeader>
        <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
          <TableHead className="w-10 bg-surface-subtle pl-3.5 pr-1 md:sticky md:left-0">
            <Checkbox
              checked={allSelected}
              indeterminate={someSelected}
              onCheckedChange={(checked) => onToggleSelectAll(Boolean(checked))}
              aria-label={t("selectAllAria")}
            />
          </TableHead>
          {COLUMNS.map((col) => {
            const active = sortKey === col.key
            const ariaSort = active
              ? sortDir === "asc"
                ? "ascending"
                : "descending"
              : "none"
            const SortIcon = !active
              ? ArrowUpDownIcon
              : sortDir === "asc"
                ? ArrowUpIcon
                : ArrowDownIcon
            const tipText = col.tip
              ? t(col.tip, { min: config.minimumHours })
              : ""

            return (
              <TableHead
                key={col.key}
                aria-sort={ariaSort}
                className={cn(
                  "h-9 bg-surface-subtle px-3 text-[11px] font-semibold text-muted-foreground",
                  col.key === "name" &&
                    "w-52 min-w-44 border-r md:sticky md:left-10"
                )}
              >
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSort(col.key)}
                    className="inline-flex items-center gap-1 hover:text-foreground focus-visible:underline focus-visible:outline-none"
                  >
                    <span>{t(col.label)}</span>
                    <SortIcon
                      className={cn(
                        "size-3 shrink-0",
                        active ? "text-info opacity-100" : "opacity-50"
                      )}
                      aria-hidden="true"
                    />
                  </button>
                  {tipText && <HelpTip text={tipText} />}
                </div>
              </TableHead>
            )
          })}
          {refreshEnabled && (
            <TableHead className="w-11 bg-surface-subtle px-2">
              <span className="sr-only">{t("refreshOne")}</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {accounts.map((a) => {
          const selected = selectedKeys.has(a.key)
          const reason = reasonText(a.reason, false, t)
          const showReason = Boolean(reason && reason !== statusText(a.status, t))
          const ranked = a.rank != null && a.rank > 0
          const isTopPriority = a.priority != null && a.priority === topPriority
          const stickyBg = selected ? "bg-accent/60" : "bg-card"

          return (
            <TableRow
              key={a.key}
              data-state={selected ? "selected" : undefined}
              className={cn(selected && "bg-accent/60")}
            >
              <TableCell
                className={cn(
                  "w-10 pl-3.5 pr-1 md:sticky md:left-0",
                  stickyBg
                )}
              >
                <Checkbox
                  checked={selected}
                  onCheckedChange={(checked) =>
                    onToggleSelect(a.key, Boolean(checked))
                  }
                  aria-label={t("selectAccountAria", { name: a.name })}
                />
              </TableCell>

              <TableCell
                className={cn(
                  "w-52 max-w-60 min-w-44 border-r px-3 py-2.5 md:sticky md:left-10",
                  stickyBg
                )}
              >
                <button
                  type="button"
                  onClick={() => onOpenAccount(a.key)}
                  title={t("detailsFor", { name: a.name })}
                  className="group/link inline-flex max-w-full items-center gap-1 text-left text-[12.5px] font-semibold text-foreground hover:text-info focus-visible:underline focus-visible:outline-none"
                >
                  <span className="truncate">{a.name}</span>
                  <ChevronRightIcon
                    className="size-3.5 shrink-0 text-muted-foreground/70 group-hover/link:text-info"
                    aria-hidden="true"
                  />
                </button>
                <span className="block text-[11px] text-muted-foreground">
                  {planText(a.plan)}
                </span>
              </TableCell>

              <TableCell className="px-3 py-2.5">
                {ranked ? (
                  <div className="inline-flex items-center gap-2 tabular-nums">
                    <Badge
                      variant={a.rank === 1 ? "success" : "secondary"}
                      className="rounded-md px-1.5 font-mono text-[11px]"
                    >
                      #{a.rank}
                    </Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      {fmtScore(a.score)}
                    </span>
                  </div>
                ) : (
                  <span className="text-muted-foreground/70">—</span>
                )}
              </TableCell>

              <TableCell className="px-3 py-2.5">
                <QuotaMeter win={a.short} lowThreshold={shortLow} />
              </TableCell>

              <TableCell className="px-3 py-2.5">
                <QuotaMeter win={a.long} lowThreshold={10} />
              </TableCell>

              <TableCell className="max-w-56 px-3 py-2.5 whitespace-normal">
                <div className="flex flex-col items-start gap-1">
                  <StatusBadge status={a.status} />
                  {showReason &&
                    (a.failure ? (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <span className="cursor-help text-[11px] text-muted-foreground underline decoration-border decoration-dotted underline-offset-4">
                              {reason}
                            </span>
                          }
                        />
                        <TooltipContent className="max-w-72 leading-relaxed">
                          {t("factFailure")}: {a.failure}
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">
                        {reason}
                      </span>
                    ))}
                </div>
              </TableCell>

              <TableCell className="px-3 py-2.5">
                <Badge
                  variant={isTopPriority ? "info" : "outline"}
                  className="min-w-8 justify-center rounded-md px-1.5 font-mono text-[11px] tabular-nums"
                >
                  {a.priority != null ? a.priority : "—"}
                </Badge>
              </TableCell>

              <TableCell className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                <span title={fmtFull(a.updated, lang)}>
                  {fmtAgo(a.updated, t, lang)}
                </span>
              </TableCell>

              {refreshEnabled && (
                <TableCell className="px-2 py-2.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={refreshing}
                    onClick={() => onRefreshAccount(a.key)}
                    aria-label={t("refreshOneAria", { name: a.name })}
                    title={t("refreshOne")}
                  >
                    {refreshing ? <Spinner /> : <RefreshCwIcon />}
                  </Button>
                </TableCell>
              )}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
