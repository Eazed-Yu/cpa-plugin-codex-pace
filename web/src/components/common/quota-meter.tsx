import { ClockIcon } from "lucide-react"
import { cn } from "cn"
import { Progress } from "@/components/ui/progress"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useI18n } from "@/i18n"
import {
  clampPct,
  fmtDurationShort,
  fmtFull,
  fmtPct,
  nowSec,
  quotaTone,
  windowResetAt,
} from "@/lib/format"
import type { QuotaWindow } from "@/lib/types"

interface QuotaMeterProps {
  win: QuotaWindow | null
  lowThreshold: number
}

export function QuotaMeter({ win, lowThreshold }: QuotaMeterProps) {
  const { lang, t } = useI18n()
  const v = win?.remaining ?? null

  if (v == null) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <div className="flex min-w-28 cursor-default flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground/70">
                <span>—</span>
              </div>
              <div className="h-1.5 w-full rounded-full border border-dashed border-border bg-transparent" />
            </div>
          }
        />
        <TooltipContent className="max-w-60 leading-relaxed">
          {t("windowUnknownNote")}
        </TooltipContent>
      </Tooltip>
    )
  }

  const ts = windowResetAt(win)
  const diff = ts != null ? ts - nowSec() : null
  const due = diff != null && diff <= 0
  const shortTime =
    ts == null ? "" : due ? t("resetDue") : fmtDurationShort(diff!, t)
  const fullTip =
    ts == null
      ? t("windowUnknownReset")
      : due
        ? `${t("resetDueTitle")} · ${fmtFull(ts, lang)}`
        : `${t("windowResetsIn", { duration: fmtDurationShort(diff!, t) })} · ${fmtFull(ts, lang)}`

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div className="flex min-w-28 cursor-default flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 tabular-nums">
              <span className="text-xs font-semibold text-foreground">
                {fmtPct(v)}
              </span>
              {shortTime && (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 text-[11px] whitespace-nowrap",
                    due ? "font-medium text-warning" : "text-muted-foreground"
                  )}
                >
                  <ClockIcon className="size-2.5 shrink-0 opacity-75" aria-hidden="true" />
                  <span>{shortTime}</span>
                </span>
              )}
            </div>
            <Progress
              value={clampPct(v)}
              tone={quotaTone(v, lowThreshold, 30)}
              aria-label={fmtPct(v)}
            />
          </div>
        }
      />
      <TooltipContent className="tabular-nums">{fullTip}</TooltipContent>
    </Tooltip>
  )
}
