import { useMemo } from "react"
import {
  ArrowLeftRightIcon,
  CheckIcon,
  CornerDownRightIcon,
  EyeIcon,
  Link2Icon,
  RepeatIcon,
  SparklesIcon,
} from "lucide-react"
import { InfoIconTip, SignalTag } from "@/components/common/signal-tag"
import { ModeBadge } from "@/components/common/status-badge"
import { Badge } from "@/components/ui/badge"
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
import { useI18n } from "@/i18n"
import { asNum, asText, asTs } from "@/lib/api"
import { fmtAgo, fmtFull, fmtLatency, reasonText } from "@/lib/format"
import {
  buildRefResolver,
  differentKnownAccounts,
  eventFallbackText,
} from "@/lib/runtime"
import type { AccountRow, PaceEvent, StatusTone } from "@/lib/types"

interface EventsTableProps {
  events: PaceEvent[]
  accounts: AccountRow[]
  onOpenAccount?: (key: string) => void
}

function resolveOutcomeVisual(e: PaceEvent, fallbackText: string): {
  tone: StatusTone
  icon: typeof CheckIcon
} {
  if (e.affinity === true) return { tone: "warning", icon: Link2Icon }
  if (fallbackText || e.fallback === true) {
    return { tone: "warning", icon: CornerDownRightIcon }
  }
  const r = asText(e.reason).toLowerCase()
  if (r.includes("tie")) return { tone: "info", icon: RepeatIcon }
  if (r === "highest_pace" || r === "pace" || r === "mode_pace") {
    return { tone: "success", icon: SparklesIcon }
  }
  if (asText(e.mode) === "observe") return { tone: "info", icon: EyeIcon }
  return { tone: "neutral", icon: CheckIcon }
}

export function EventsTable({
  events,
  accounts,
  onOpenAccount,
}: EventsTableProps) {
  const { lang, t } = useI18n()
  const resolveRef = useMemo(() => buildRefResolver(accounts), [accounts])

  return (
    <Table className="min-w-[740px] text-xs">
      <TableCaption className="sr-only">{t("navHistory")}</TableCaption>
      <TableHeader>
        <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
          <TableHead className="h-9 px-3 text-[11px] font-semibold text-muted-foreground">
            {t("colTime")}
          </TableHead>
          <TableHead className="h-9 px-3 text-[11px] font-semibold text-muted-foreground">
            {t("colModel")}
          </TableHead>
          <TableHead className="h-9 px-3 text-[11px] font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              {t("colAccount")}
              <InfoIconTip text={t("tipEventAccount")} />
            </span>
          </TableHead>
          <TableHead className="h-9 px-3 text-[11px] font-semibold text-muted-foreground">
            {t("colMode")}
          </TableHead>
          <TableHead className="h-9 px-3 text-[11px] font-semibold text-muted-foreground">
            {t("colReason")}
          </TableHead>
          <TableHead className="h-9 px-3 text-right text-[11px] font-semibold text-muted-foreground">
            <span className="inline-flex items-center justify-end gap-1">
              {t("colLatency")}
              <InfoIconTip text={t("tipLatency")} />
            </span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((e, index) => {
          const at = asTs(e.at)
          const rec = asText(e.recommended)
          const act = asText(e.actual)
          const displayAccount = act || rec
          const resolvedKey = displayAccount ? resolveRef(displayAccount) : null
          const different = differentKnownAccounts(rec, act, resolveRef)
          const onlyRecommended = !act && Boolean(rec)

          const fallbackText = eventFallbackText(e, t)
          const why: string[] = []
          for (const candidate of [
            e.affinity === true ? t("eSessionAffinity") : "",
            fallbackText,
            reasonText(e.reason, true, t),
          ]) {
            if (candidate && !why.includes(candidate)) why.push(candidate)
          }

          const count = asNum(e.count)
          const priority = asNum(e.priority)
          const poolChip =
            count != null
              ? t("candidatesBadge", { n: count, p: priority != null ? priority : "—" })
              : ""
          const visual = resolveOutcomeVisual(e, fallbackText)

          return (
            <TableRow key={`${at ?? 0}-${index}`}>
              <TableCell className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span className="cursor-default tabular-nums">
                        {fmtAgo(at, t, lang)}
                      </span>
                    }
                  />
                  {at != null && <TooltipContent>{fmtFull(at, lang)}</TooltipContent>}
                </Tooltip>
              </TableCell>

              <TableCell className="max-w-48 px-3 py-2.5">
                {e.model ? (
                  <Badge
                    variant="outline"
                    className="max-w-full rounded-md font-mono text-[11px] font-normal"
                  >
                    <span className="truncate">{asText(e.model)}</span>
                  </Badge>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>

              <TableCell className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {resolvedKey && onOpenAccount ? (
                    <button
                      type="button"
                      onClick={() => onOpenAccount(resolvedKey)}
                      className="max-w-44 truncate text-left font-medium text-foreground hover:text-info hover:underline focus-visible:underline focus-visible:outline-none"
                    >
                      {displayAccount}
                    </button>
                  ) : (
                    <span className="max-w-44 truncate font-medium text-foreground">
                      {displayAccount || "—"}
                    </span>
                  )}

                  {onlyRecommended && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Badge
                            variant="secondary"
                            className="h-5 cursor-default gap-1 px-1.5 text-[10px]"
                          >
                            <EyeIcon className="size-2.5" />
                            {t("recommendedBadge")}
                          </Badge>
                        }
                      />
                      <TooltipContent>{t("eventOnlyRecommended")}</TooltipContent>
                    </Tooltip>
                  )}

                  {different && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Badge
                            variant="warning"
                            className="h-5 cursor-default gap-1 px-1.5 text-[10px]"
                          >
                            <ArrowLeftRightIcon className="size-2.5" />
                            {t("tagDiffAccount")}
                          </Badge>
                        }
                      />
                      <TooltipContent>
                        {t("eventRecommended", { name: rec })}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </TableCell>

              <TableCell className="px-3 py-2.5">
                <ModeBadge mode={asText(e.mode)} />
              </TableCell>

              <TableCell className="px-3 py-2.5">
                {why.length > 0 ? (
                  <SignalTag
                    label={why[0]}
                    tone={visual.tone}
                    icon={visual.icon}
                    hoverTitle={why[0]}
                    hoverDescription={why.length > 1 ? why.slice(1).join(" · ") : undefined}
                    hoverMeta={
                      poolChip ? (
                        <div className="flex items-center gap-1.5">
                          <Badge variant="secondary" className="font-mono text-[10.5px]">
                            {poolChip}
                          </Badge>
                        </div>
                      ) : undefined
                    }
                    className="h-5.5 max-w-48 truncate px-2 text-[11px]"
                  />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>

              <TableCell className="px-3 py-2.5 text-right font-mono text-[11.5px] tabular-nums text-muted-foreground">
                {fmtLatency(asNum(e.micros))}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
