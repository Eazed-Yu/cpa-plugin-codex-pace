import { cn } from "cn"
import { HelpTip } from "@/components/common/help-tip"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/i18n"
import { affinityText, strategyText } from "@/lib/format"
import { runtimeSummary } from "@/lib/runtime"
import type { PaceState } from "@/lib/types"

interface HeroCardProps {
  state: PaceState
  onGoSettings: () => void
}

export function HeroCard({ state, onGoSettings }: HeroCardProps) {
  const { t } = useI18n()
  const rt = runtimeSummary(state, t)

  const dotClass =
    rt.tone === "success"
      ? "bg-success"
      : rt.tone === "info"
        ? "bg-info"
        : rt.tone === "warning"
          ? "bg-warning"
          : "bg-muted-foreground/60"

  return (
    <Card className={cn(rt.tone === "warning" && "ring-warning/40")}>
      <CardContent className="flex flex-wrap items-center gap-x-9 gap-y-4 py-1">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-foreground">
            <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", dotClass)} />
            <span>{rt.label}</span>
          </h2>
          <p className="mt-1 text-[13.5px] text-muted-foreground">{rt.desc}</p>
        </div>

        <dl className="flex flex-wrap gap-7">
          <div className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>{t("summaryStrategy")}</span>
              <HelpTip text={t("tipStrategy")} />
            </dt>
            <dd className="text-sm font-semibold text-foreground">
              {strategyText(state.strategy, t)}
            </dd>
          </div>

          <div className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>{t("summaryAffinity")}</span>
              <HelpTip text={t("tipAffinity")} />
            </dt>
            <dd className="text-sm font-semibold text-foreground">
              {affinityText(state.affinity, t)}
            </dd>
          </div>
        </dl>

        <Button type="button" variant="outline" size="lg" onClick={onGoSettings}>
          {t("changeMode")}
        </Button>
      </CardContent>
    </Card>
  )
}
