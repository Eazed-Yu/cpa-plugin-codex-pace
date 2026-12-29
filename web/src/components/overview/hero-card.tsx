import {
  CpuIcon,
  EyeIcon,
  GaugeIcon,
  Link2Icon,
  ShieldAlertIcon,
  ShieldIcon,
  ShuffleIcon,
  SlidersHorizontalIcon,
} from "lucide-react"
import { cn } from "cn"
import { SignalTag } from "@/components/common/signal-tag"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/i18n"
import { affinityText, modeLabel, strategyText } from "@/lib/format"
import { runtimeSummary } from "@/lib/runtime"
import type { PaceState, SettingsJumpOptions, StatusTone } from "@/lib/types"

interface HeroCardProps {
  state: PaceState
  onJumpSettings: (opts?: SettingsJumpOptions) => void
}

export function HeroCard({ state, onJumpSettings }: HeroCardProps) {
  const { t } = useI18n()
  const rt = runtimeSummary(state, t)

  const mode = state.config.mode
  const ModeIcon =
    mode === "pace" ? GaugeIcon : mode === "observe" ? EyeIcon : ShieldIcon
  const modeTone: StatusTone =
    mode === "pace" ? "success" : mode === "observe" ? "info" : "neutral"
  const modeTip =
    mode === "pace"
      ? t("tipPace")
      : mode === "observe"
        ? t("tipObserve")
        : t("tipNative")

  const roleLabel =
    state.role === "scheduler"
      ? t("tagRoleScheduler")
      : state.role === "advisor"
        ? t("tagRoleAdvisor")
        : t("tagRoleUnknown")

  const affinityMismatch = rt.alert && state.storage !== "error" && state.rosterFresh
  const affinityTone: StatusTone = affinityMismatch
    ? "warning"
    : state.affinity === "on"
      ? "info"
      : "neutral"

  return (
    <Card className={cn(rt.alert && "border-warning/45")}>
      <CardContent className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <SignalTag
            label={rt.label}
            tone={rt.tone}
            dot
            pulse={rt.tone === "success"}
            hoverTitle={rt.label}
            hoverDescription={rt.desc}
            actionHint={t("clickToSettings")}
            onClick={() => onJumpSettings({ section: "mode" })}
            className="h-7 px-3 text-xs font-semibold"
          />

          <SignalTag
            label={modeLabel(mode, t)}
            tone={modeTone}
            icon={ModeIcon}
            hoverTitle={`${t("secMode")} · ${modeLabel(mode, t)}`}
            hoverDescription={modeTip}
            actionHint={t("clickToSettings")}
            onClick={() => onJumpSettings({ section: "mode" })}
          />

          <SignalTag
            label={strategyText(state.strategy, t)}
            tone="neutral"
            icon={ShuffleIcon}
            hoverTitle={`${t("summaryStrategy")} · ${strategyText(state.strategy, t)}`}
            hoverDescription={t("tipStrategy")}
          />

          <SignalTag
            label={`${t("summaryAffinity")}: ${affinityText(state.affinity, t)}`}
            tone={affinityTone}
            icon={affinityMismatch ? ShieldAlertIcon : Link2Icon}
            hoverTitle={`${t("summaryAffinity")} · ${affinityText(state.affinity, t)}`}
            hoverDescription={affinityMismatch ? rt.desc : t("tipAffinity")}
            actionHint={affinityMismatch ? t("clickToFix") : undefined}
            onClick={
              affinityMismatch
                ? () => onJumpSettings({ section: "mode" })
                : undefined
            }
          />

          <SignalTag
            label={roleLabel}
            tone={state.role === "unknown" ? "warning" : "neutral"}
            icon={CpuIcon}
            hoverTitle={roleLabel}
            hoverDescription={t("tagRoleTip")}
          />
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onJumpSettings({ section: "mode" })}
          className="ml-auto"
        >
          <SlidersHorizontalIcon data-icon="inline-start" />
          {t("changeMode")}
        </Button>
      </CardContent>
    </Card>
  )
}
