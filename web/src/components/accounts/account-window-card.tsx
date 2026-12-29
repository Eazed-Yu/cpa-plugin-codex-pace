import { ClockIcon, ShieldAlertIcon } from "lucide-react"
import { cn } from "cn"
import { InfoIconTip } from "@/components/common/signal-tag"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useI18n } from "@/i18n"
import {
  clampPct,
  fmtDateTime,
  fmtDurationShort,
  fmtPct,
  fmtScore,
  nowSec,
  quotaTone,
  windowResetAt,
} from "@/lib/format"
import type { AccountRow, PaceConfig, QuotaWindow } from "@/lib/types"

export function AccountWindowCard({
  win,
  kind,
  config,
}: {
  win: QuotaWindow | null
  kind: "short" | "long"
  config: PaceConfig
}) {
  const { lang, t } = useI18n()
  const label = kind === "short" ? t("windowShortLabel") : t("windowLongLabel")

  if (!win) {
    return (
      <Card size="sm" className="bg-popover">
        <CardContent className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
            <span>{label}</span>
            <InfoIconTip text={t("windowUnknownNote")} />
          </div>
          <div className="text-xl font-semibold text-muted-foreground">—</div>
          <div className="h-1.5 w-full rounded-full border border-dashed border-border" />
        </CardContent>
      </Card>
    )
  }

  const low = kind === "short" ? (config.protect ? config.threshold : 10) : 10
  const pct = win.remaining
  const ts = windowResetAt(win)
  const diff = ts != null ? ts - nowSec() : null
  const due = diff != null && diff <= 0

  return (
    <Card size="sm" className="bg-popover">
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
          <span>{label}</span>
          {ts != null && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Badge
                    variant={due ? "warning" : "secondary"}
                    className="h-5 cursor-default gap-1 px-1.5 text-[10.5px] tabular-nums"
                  >
                    <ClockIcon className="size-2.5" />
                    {due ? t("resetDue") : fmtDurationShort(diff!, t)}
                  </Badge>
                }
              />
              <TooltipContent>{fmtDateTime(ts, lang)}</TooltipContent>
            </Tooltip>
          )}
        </div>

        {pct == null ? (
          <div className="text-xl font-semibold text-muted-foreground">—</div>
        ) : (
          <div className="text-2xl leading-none font-bold tracking-tight tabular-nums text-foreground">
            {fmtPct(pct).replace("%", "")}
            <span className="ml-0.5 text-xs font-medium text-muted-foreground">%</span>
          </div>
        )}

        {pct != null && (
          <Progress
            value={clampPct(pct)}
            tone={quotaTone(pct, low, 30)}
            aria-label={fmtPct(pct)}
          />
        )}
      </CardContent>
    </Card>
  )
}

export function AccountPaceFormula({
  account,
  config,
}: {
  account: AccountRow
  config: PaceConfig
}) {
  const { t } = useI18n()
  const w = account.long
  const rem = w?.remaining ?? null
  const ts = windowResetAt(w)

  if (rem == null || ts == null) {
    return (
      <span className="text-xs text-muted-foreground">
        {t("drawerScoreUnavailable")}
      </span>
    )
  }

  const hours = (ts - nowSec()) / 3600
  if (hours <= 0) {
    return <span className="text-xs text-warning">{t("resetDue")}</span>
  }

  const clampedHours = Math.max(hours, config.minimumHours)
  const base = rem / clampedHours
  const adjusted =
    account.score != null &&
    Math.abs(account.score - base) > Math.max(0.02, Math.abs(base) * 0.01)

  return (
    <div className="flex flex-wrap items-center gap-2">
      {account.rank != null && account.rank > 0 && (
        <Badge
          variant={account.rank === 1 ? "success" : "secondary"}
          className="rounded-md px-1.5 font-mono text-xs"
        >
          #{account.rank}
        </Badge>
      )}
      <strong className="text-lg font-bold tabular-nums text-foreground">
        {fmtScore(account.score ?? base)}
      </strong>
      <span
        className={cn(
          "rounded-md border bg-card px-2 py-0.5 font-mono text-xs text-muted-foreground"
        )}
      >
        {t("drawerBaseFormula", {
          remaining: fmtScore(rem),
          hours: fmtScore(clampedHours),
        })}
      </span>
      {adjusted && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Badge variant="warning" className="h-5 cursor-default gap-1 px-1.5 text-[10.5px]">
                <ShieldAlertIcon className="size-3" />
                {t("tagShortProtect")}
              </Badge>
            }
          />
          <TooltipContent className="max-w-64 leading-relaxed">
            {t("drawerScoreDiff")}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}
