import { cn } from "cn"
import { HelpTip } from "@/components/common/help-tip"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { useI18n } from "@/i18n"
import {
  clampPct,
  fmtDateTime,
  fmtDuration,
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
            <HelpTip text={t("windowUnknownNote")} />
          </div>
          <div className="text-lg font-semibold text-muted-foreground">
            {t("noData")}
          </div>
        </CardContent>
      </Card>
    )
  }

  const low = kind === "short" ? (config.protect ? config.threshold : 10) : 10
  const pct = win.remaining
  const ts = windowResetAt(win)
  const diff = ts != null ? ts - nowSec() : null

  return (
    <Card size="sm" className="bg-popover">
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
          <span>{label}</span>
        </div>

        {pct == null ? (
          <div className="text-lg font-semibold text-muted-foreground">
            {t("noData")}
          </div>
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

        <div className="flex flex-col text-[11px] leading-snug text-muted-foreground">
          {ts == null ? (
            <span>{t("windowUnknownReset")}</span>
          ) : (
            <>
              <span className={cn(diff != null && diff <= 0 && "font-medium text-warning")}>
                {diff != null && diff > 0
                  ? t("windowResetsIn", { duration: fmtDuration(diff, t) })
                  : t("windowEnded")}
              </span>
              <span className="text-[10.5px] opacity-80">
                {fmtDateTime(ts, lang)}
              </span>
            </>
          )}
        </div>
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
      <p className="text-xs text-muted-foreground">{t("drawerScoreUnavailable")}</p>
    )
  }

  const hours = (ts - nowSec()) / 3600
  if (hours <= 0) {
    return <p className="text-xs text-muted-foreground">{t("resetDue")}</p>
  }

  const clampedHours = Math.max(hours, config.minimumHours)
  const base = rem / clampedHours
  const adjusted =
    account.score != null &&
    Math.abs(account.score - base) > Math.max(0.02, Math.abs(base) * 0.01)

  return (
    <div className="flex flex-wrap items-center gap-2.5">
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
      <span className="rounded-md border bg-card px-2 py-0.5 font-mono text-xs text-foreground">
        {t("drawerBaseFormula", {
          remaining: fmtScore(rem),
          hours: fmtScore(clampedHours),
        })}
      </span>
      {adjusted && <HelpTip text={t("drawerScoreDiff")} />}
    </div>
  )
}
