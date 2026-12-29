import { cn } from "cn"
import { Progress } from "@/components/ui/progress"
import { useI18n } from "@/i18n"
import { clampPct, fmtPct, fmtReset, quotaTone } from "@/lib/format"
import type { QuotaWindow } from "@/lib/types"

interface QuotaMeterProps {
  win: QuotaWindow | null
  lowThreshold: number
}

export function QuotaMeter({ win, lowThreshold }: QuotaMeterProps) {
  const { lang, t } = useI18n()
  const v = win?.remaining ?? null

  if (v == null) {
    return <span className="text-xs text-muted-foreground/75">{t("noData")}</span>
  }

  const reset = fmtReset(win, t, lang)
  const resetLabel =
    reset.text === "—"
      ? ""
      : reset.due
        ? reset.text
        : t("resetShort", { duration: reset.text })

  return (
    <div className="flex min-w-28 flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 tabular-nums">
        <span className="text-xs font-semibold text-foreground">{fmtPct(v)}</span>
        {resetLabel && (
          <span
            title={reset.title}
            className={cn(
              "text-[11px] whitespace-nowrap",
              reset.due ? "font-medium text-warning" : "text-muted-foreground"
            )}
          >
            {resetLabel}
          </span>
        )}
      </div>
      <Progress
        value={clampPct(v)}
        tone={quotaTone(v, lowThreshold, 30)}
        aria-label={fmtPct(v)}
      />
    </div>
  )
}
