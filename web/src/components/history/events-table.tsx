import { useMemo } from "react"
import { cn } from "cn"
import { HelpTip } from "@/components/common/help-tip"
import { ModeBadge } from "@/components/common/status-badge"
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
import { buildRefResolver, differentKnownAccounts, eventFallbackText } from "@/lib/runtime"
import type { AccountRow, PaceEvent } from "@/lib/types"

interface EventsTableProps {
  events: PaceEvent[]
  accounts: AccountRow[]
}

export function EventsTable({ events, accounts }: EventsTableProps) {
  const { lang, t } = useI18n()
  const resolveRef = useMemo(() => buildRefResolver(accounts), [accounts])

  return (
    <Table className="min-w-[780px] text-xs">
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
            <span className="inline-flex items-center gap-1.5">
              {t("colAccount")}
              <HelpTip text={t("tipEventAccount")} />
            </span>
          </TableHead>
          <TableHead className="h-9 px-3 text-[11px] font-semibold text-muted-foreground">
            {t("colMode")}
          </TableHead>
          <TableHead className="h-9 px-3 text-[11px] font-semibold text-muted-foreground">
            {t("colReason")}
          </TableHead>
          <TableHead className="h-9 px-3 text-right text-[11px] font-semibold text-muted-foreground">
            <span className="inline-flex items-center justify-end gap-1.5">
              {t("colLatency")}
              <HelpTip text={t("tipLatency")} />
            </span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((e, index) => {
          const at = asTs(e.at)
          const rec = asText(e.recommended)
          const act = asText(e.actual)
          const different = differentKnownAccounts(rec, act, resolveRef)
          const note = !act
            ? rec
              ? t("eventOnlyRecommended")
              : ""
            : different
              ? t("eventRecommended", { name: rec })
              : ""

          const why: string[] = []
          for (const candidate of [
            e.affinity === true ? t("eSessionAffinity") : "",
            eventFallbackText(e, t),
            reasonText(e.reason, true, t),
          ]) {
            if (candidate && !why.includes(candidate)) why.push(candidate)
          }

          const count = asNum(e.count)
          const priority = asNum(e.priority)
          const poolText =
            count != null
              ? t("recentCandidates", { n: count, p: priority != null ? priority : "—" })
              : ""
          const reasonTip = poolText ? [...why, poolText].join(" · ") : ""

          return (
            <TableRow key={`${at ?? 0}-${index}`}>
              <TableCell className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                <span title={fmtFull(at, lang)}>{fmtAgo(at, t, lang)}</span>
              </TableCell>
              <TableCell className="max-w-52 px-3 py-2.5 font-mono text-[11.5px] break-words whitespace-normal text-foreground">
                {asText(e.model) || "—"}
              </TableCell>
              <TableCell className="px-3 py-2.5 whitespace-normal">
                <span className="font-medium text-foreground">{act || rec || "—"}</span>
                {note && (
                  <span
                    className={cn(
                      "block text-[11px]",
                      different ? "text-warning" : "text-muted-foreground"
                    )}
                  >
                    {note}
                  </span>
                )}
              </TableCell>
              <TableCell className="px-3 py-2.5">
                <ModeBadge mode={asText(e.mode)} />
              </TableCell>
              <TableCell className="max-w-56 px-3 py-2.5 whitespace-normal text-muted-foreground">
                {reasonTip ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span className="cursor-help underline decoration-border decoration-dotted underline-offset-4">
                          {why[0] || "—"}
                        </span>
                      }
                    />
                    <TooltipContent className="max-w-72 leading-relaxed">
                      {reasonTip}
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  <span>{why[0] || "—"}</span>
                )}
              </TableCell>
              <TableCell className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                {fmtLatency(asNum(e.micros))}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
