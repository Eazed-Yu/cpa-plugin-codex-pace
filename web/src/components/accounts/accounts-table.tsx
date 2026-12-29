import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  RepeatIcon,
  ShieldAlertIcon,
  SparklesIcon,
} from "lucide-react"
import { cn } from "cn"
import { QuotaMeter } from "@/components/common/quota-meter"
import { InfoIconTip, SignalTag } from "@/components/common/signal-tag"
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
  confidenceText,
  fmtAgo,
  fmtFull,
  fmtScore,
  nowSec,
  planText,
  reasonText,
  sourceText,
  statusText,
  statusTone,
  windowResetAt,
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
  { key: "status", label: "colStatus" },
  { key: "priority", label: "colPriority", tip: "tipPriority" },
  { key: "updated", label: "factUpdated" },
]

function ConfidenceBars({ confidence }: { confidence: string | number | null }) {
  const s = typeof confidence === "string" ? confidence.toLowerCase() : ""
  const level =
    s === "high" ? 3 : s === "medium" || s === "med" ? 2 : s === "low" ? 1 : 0
  const activeColor =
    level === 3 ? "bg-success" : level === 2 ? "bg-info" : level === 1 ? "bg-warning" : "bg-muted-foreground/30"

  return (
    <span className="inline-flex items-end gap-0.5" aria-hidden="true">
      {[1, 2, 3].map((bar) => (
        <span
          key={bar}
          className={cn(
            "w-0.5 rounded-full",
            bar === 1 ? "h-1.5" : bar === 2 ? "h-2.5" : "h-3.5",
            bar <= level ? activeColor : "bg-border"
          )}
        />
      ))}
    </span>
  )
}

function ReasonChip({ account }: { account: AccountRow }) {
  const { t } = useI18n()
  const raw = account.reason.toLowerCase()

  if (raw === "short_protection" || raw === "short_protected") {
    return (
      <Badge variant="warning" className="h-5 gap-1 px-1.5 text-[10.5px]">
        <ShieldAlertIcon className="size-3" />
        {t("tagShortProtect")}
      </Badge>
    )
  }
  if (raw === "tie_rotation" || raw === "tie") {
    return (
      <Badge variant="info" className="h-5 gap-1 px-1.5 text-[10.5px]">
        <RepeatIcon className="size-3" />
        {t("tagTieRotate")}
      </Badge>
    )
  }
  if (raw === "lower_priority") {
    return (
      <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[10.5px]">
        <ArrowDownIcon className="size-3" />
        {t("tagLowerTier")}
      </Badge>
    )
  }
  if (raw === "highest_pace" && account.rank === 1) {
    return (
      <Badge variant="success" className="h-5 gap-1 px-1.5 text-[10.5px]">
        <SparklesIcon className="size-3" />
        {t("tagTopPick")}
      </Badge>
    )
  }
  return null
}

function formulaHint(account: AccountRow, minHours: number, t: ReturnType<typeof useI18n>["t"]): string {
  const rem = account.long?.remaining
  const ts = windowResetAt(account.long)
  if (rem == null || ts == null) return t("drawerScoreUnavailable")
  const hours = (ts - nowSec()) / 3600
  if (hours <= 0) return t("resetDue")
  const clamped = Math.max(hours, minHours)
  return `${t("drawerBaseFormula", {
    remaining: fmtScore(rem),
    hours: fmtScore(clamped),
  })} = ${fmtScore(account.score ?? rem / clamped)}`
}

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
    <Table className="min-w-[920px] text-xs">
      <TableCaption className="sr-only">{t("navAccounts")}</TableCaption>
      <TableHeader>
        <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
          <TableHead className="w-10 bg-surface-subtle pr-1 pl-3.5 md:sticky md:left-0">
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
                <div className="inline-flex items-center gap-1">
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
                  {tipText && <InfoIconTip text={tipText} />}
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
          const tone = statusTone(a.status)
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
                  "w-10 pr-1 pl-3.5 md:sticky md:left-0",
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
                <div className="flex flex-col items-start gap-1">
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
                  {a.plan && (
                    <Badge
                      variant="outline"
                      className="h-4.5 rounded-md px-1.5 text-[10px] font-medium text-muted-foreground"
                    >
                      {planText(a.plan)}
                    </Badge>
                  )}
                </div>
              </TableCell>

              <TableCell className="px-3 py-2.5">
                {ranked ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div className="inline-flex cursor-default items-center gap-1.5 tabular-nums">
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
                      }
                    />
                    <TooltipContent className="font-mono text-[11px]">
                      {formulaHint(a, config.minimumHours, t)}
                    </TooltipContent>
                  </Tooltip>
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

              <TableCell className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <SignalTag
                    label={statusText(a.status, t)}
                    tone={tone}
                    dot={!a.failure}
                    icon={a.failure ? AlertTriangleIcon : undefined}
                    hoverTitle={statusText(a.status, t)}
                    hoverDescription={reason || t("noneRecorded")}
                    hoverMeta={
                      a.failure ? (
                        <div className="rounded-md bg-destructive/10 px-2 py-1 font-mono text-[11px] text-destructive">
                          {t("factFailure")}: {a.failure}
                        </div>
                      ) : undefined
                    }
                    actionHint={t("clickToDetails")}
                    onClick={() => onOpenAccount(a.key)}
                    className="h-5.5 px-2 text-[11px]"
                  />
                  <ReasonChip account={a} />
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
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span className="inline-flex cursor-default items-center gap-1.5">
                        <ConfidenceBars confidence={a.confidence} />
                        <span>{fmtAgo(a.updated, t, lang)}</span>
                      </span>
                    }
                  />
                  <TooltipContent className="flex flex-col gap-0.5 text-[11px]">
                    {a.updated != null && (
                      <span className="tabular-nums">{fmtFull(a.updated, lang)}</span>
                    )}
                    <span>{t("sourceLabel", { source: sourceText(a.source, t) })}</span>
                    <span>
                      {t("confidenceLabel", {
                        level: confidenceText(a.confidence, t),
                      })}
                    </span>
                  </TooltipContent>
                </Tooltip>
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
